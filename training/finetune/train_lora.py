#!/usr/bin/env python3
"""
train_lora.py — تدريب LoRA حقيقي على نموذج مفتوح المصدر ببياناتك.

⚠️  هذا هو "التدريب" بالمعنى التقني: كيبدّل أوزان نسخة من Qwen/Llama
    عندك. ما كيبدّلش أوزان Groq/Claude/OpenRouter — هذوك مغلقين و APIs فقط.

شنو يحتاج:
  • GPU واحدة 16GB على الأقل (RTX 4090 / A100 / Colab Pro / RunPod).
    بلا GPU، هاد السكريبت ما يمشيش.
  • data/train.jsonl من export-dataset.mjs (1000+ مثال أحسن).
  • 15-60 دقيقة للتدريب حسب الحجم.

التشغيل:
  pip install -r finetune/requirements.txt
  python finetune/train_lora.py --data data/train.jsonl --out out/nova-lora

من بعد التصدير:
  python finetune/train_lora.py --merge --out out/nova-merged   # دمج الأوزان
  (ومن بعد: تحويل GGUF باش تشغلو فـ Ollama، ولا ترفعو لـ HF وتستعملو عبر API)
"""

import argparse
import json
from dataclasses import dataclass

import torch
from datasets import load_dataset
from peft import LoraConfig, PeftModel, get_peft_model
from transformers import AutoModelForCausalLM, AutoTokenizer, TrainingArguments
from trl import SFTTrainer

BASE_MODEL = "Qwen/Qwen2.5-7B-Instruct"


def load_records(path: str):
    records = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            r = json.loads(line)
            msgs = r.get("messages") or []
            if len(msgs) >= 2:
                records.append({"messages": msgs})
    if len(records) < 50:
        raise SystemExit(f"✖ غير {len(records)} مثال. التدريب المفيد كيحتاج 500+ على الأقل.")
    return records


@dataclass
class Args:
    data: str
    out: str
    base: str
    epochs: float
    lr: float
    merge: bool


def train(a: Args):
    records = load_records(a.data)
    print(f"• {len(records)} مثال تدريبي")

    tokenizer = AutoTokenizer.from_pretrained(a.base, trust_remote_code=True)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    model = AutoModelForCausalLM.from_pretrained(
        a.base,
        torch_dtype=torch.bfloat16,
        device_map="auto",
        trust_remote_code=True,
    )
    model.config.use_cache = False

    lora = LoraConfig(
        r=16,
        lora_alpha=32,
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
    )
    model = get_peft_model(model, lora)
    model.print_trainable_parameters()

    dataset = load_dataset("json", data_files=a.data, split="train")

    def to_text(ex):
        return {
            "text": tokenizer.apply_chat_template(
                ex["messages"], tokenize=False, add_generation_prompt=False
            )
        }

    dataset = dataset.map(to_text, remove_columns=dataset.column_names)

    args = TrainingArguments(
        output_dir=a.out,
        num_train_epochs=a.epochs,
        per_device_train_batch_size=2,
        gradient_accumulation_steps=8,
        learning_rate=a.lr,
        lr_scheduler_type="cosine",
        warmup_ratio=0.05,
        logging_steps=10,
        save_strategy="epoch",
        bf16=torch.cuda.is_bf16_supported(),
        optim="paged_adamw_8bit",
        report_to=[],
        gradient_checkpointing=True,
    )

    trainer = SFTTrainer(
        model=model,
        args=args,
        train_dataset=dataset,
        dataset_text_field="text",
        max_seq_length=2048,
        tokenizer=tokenizer,
    )
    trainer.train()
    trainer.save_model(a.out)
    tokenizer.save_pretrained(a.out)
    print(f"✅ LoRA محفوظ فـ {a.out}")


def merge(a: Args):
    base = AutoModelForCausalLM.from_pretrained(a.base, torch_dtype=torch.bfloat16, device_map="auto")
    merged = PeftModel.from_pretrained(base, a.out).merge_and_unload()
    merged.save_pretrained(a.out)
    AutoTokenizer.from_pretrained(a.base).save_pretrained(a.out)
    print(f"✅ أوزان مدموجة فـ {a.out}")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--data", default="data/train.jsonl")
    p.add_argument("--out", default="out/nova-lora")
    p.add_argument("--base", default=BASE_MODEL)
    p.add_argument("--epochs", type=float, default=3)
    p.add_argument("--lr", type=float, default=1e-4)
    p.add_argument("--merge", action="store_true", help="دمج LoRA مع النموذج الأساسي")
    ns = p.parse_args()
    a = Args(ns.data, ns.out, ns.base, ns.epochs, ns.lr, ns.merge)

    if not torch.cuda.is_available() and not a.merge:
        raise SystemExit("✖ ماكاينش GPU. استعمل Colab/RunPod، ولا اكتفي بالـ RAG + التقييم.")

    merge(a) if a.merge else train(a)
