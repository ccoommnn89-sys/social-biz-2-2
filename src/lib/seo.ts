export function pageHead(title: string, description: string) {
  const full = `${title} | SOCIAL BIZ IQ 2`;
  const previewImage = "https://social-biz-2-2.ccoommnn89.workers.dev/social-preview.jpg";
  return {
    meta: [
      { title: full },
      { name: "description", content: description },
      { property: "og:title", content: full },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:image", content: previewImage },
      { property: "og:image:width", content: "188" },
      { property: "og:image:height", content: "131" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: previewImage },
    ],
  };
}
