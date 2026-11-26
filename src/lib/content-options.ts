// Choices shown on Create Content. Menu items come only from the client's published menu
// (Requirements §1 and §18); the app never invents items (brand rule).
export const CATEGORIES = [
  ["special", "Special"],
  ["event", "Event"],
  ["new_menu_item", "New menu item"],
  ["behind_the_scenes", "Behind-the-scenes"],
  ["staff_spotlight", "Staff spotlight"],
  ["customer_photo", "Customer photo"],
  ["poll", "Poll"],
  ["pie_of_the_week", "Pie of the week"],
  ["catering", "Catering"],
  ["community", "Community"],
  ["origin_story", "Origin story"],
] as const;

export const AUDIENCES = [
  ["ksu_students", "KSU students"],
  ["families", "Families"],
  ["local_professionals", "Local professionals"],
  ["catering_clients", "Catering clients"],
] as const;

export const PLATFORMS = [
  { id: "facebook", label: "Facebook (store page)", route: "Posts directly", needsVideo: false },
  { id: "instagram", label: "Instagram", route: "Export to corporate", needsVideo: false },
  { id: "tiktok", label: "TikTok", route: "Export to corporate · needs video", needsVideo: true },
  { id: "youtube", label: "YouTube", route: "Export to corporate · needs video", needsVideo: true },
] as const;

export const MENU_ITEMS = [
  "Fried okra", "Fried pickles", "Fried green tomatoes",
  "A la carte chicken", "Chicken tenders", "Snack box",
  "3-Piece Dark Plate", "Chicken plate (beans, slaw, white bread)", "Kids' meal",
  "House-made sides", "Pecan pie", "Chess pie", "Chocolate chess pie", "Sweet potato pie", "Coconut pie",
] as const;

// Upload limits. Images per FR-CD-02; videos capped at 50 MB by the Supabase free tier
// (FR-CD-03 asks for 500 MB, documented as designed-only).
export const LIMITS = { maxImages: 10, imageMb: 10, maxVideos: 1, videoMb: 50, textMax: 2200 } as const;
export const IMAGE_TYPES = ["image/jpeg", "image/png"] as const;
export const VIDEO_TYPES = ["video/mp4", "video/quicktime"] as const;
