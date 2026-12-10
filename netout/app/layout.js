import "./globals.css";
export const metadata = {
  title: "NetOut — A world worth watching",
  description:
    "Discover movies, TV shows, anime and dramas. Your next obsession starts here.",
  manifest: "/manifest.webmanifest",
};
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
