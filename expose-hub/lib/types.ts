export type Category = {
  id: string;
  slug: string;
  name: string;
  emoji: string | null;
  accent: string | null;
  sort_order: number;
};

export type Video = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  thumbnail_url: string | null;
  video_url: string | null;
  embed_url: string | null;
  category_id: string | null;
  tags: string[] | null;
  duration: string | null;
  is_active: boolean;
  sort_order: number;
  view_count: number;
  created_at: string;
  updated_at: string | null;
  category?: { name: string; slug: string; emoji: string | null } | null;
};

export type Tutorial = {
  id: string;
  title: string;
  description: string | null;
  thumbnail_url: string | null;
  embed_content: string | null;
  link_url: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
};

export type HubLink = {
  id: string;
  title: string;
  description: string | null;
  icon: string | null;
  url: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
};

export type Content = {
  videos: Video[];
  categories: Category[];
  tutorials: Tutorial[];
  links: HubLink[];
  source: "supabase" | "demo";
};
