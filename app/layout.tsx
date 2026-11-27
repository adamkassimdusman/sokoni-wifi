import "./globals.css";
export const metadata = {
  title: "Sokoni WiFi · Connected business",
  description: "Local hotspot billing and management",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
