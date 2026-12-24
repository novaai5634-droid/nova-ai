export type Me = {
  id: string;
  name: string;
  email: string;
  locale: string;
  theme: string;
  accounts?: string[];
};

export type Source = { title: string; url: string; snippet: string };

export type Attachment = {
  name: string;
  size: number;
  type?: string;
  content?: string;
};

export type MsgMeta = {
  sources?: Source[];
  image?: { url: string; prompt: string };
  mode?: string;
  auto?: boolean;
  attachments?: Attachment[];
  rating?: "up" | "down" | null;
  reviewed?: boolean;
};

export type Msg = {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta?: MsgMeta | null;
  error?: boolean;
  retryText?: string;
  /** كيتكتب دابا (بثّ مباشر) */
  streaming?: boolean;
  /** مرحلة البحث قبل ما يبدا النص */
  searching?: boolean;
};

export type HistoryItem = { id: string; service: string; title: string };

export type ChatResponse = {
  errorCode?: string;
  conversationId?: string;
  routed?: string;
  assistant?: { id: string; content: string; meta: MsgMeta | null; retryText?: string };
};
