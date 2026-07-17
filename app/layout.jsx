import "./globals.css";

export const metadata = {
  title: "JoSAA Letter Verifier",
  description: "Verify JoSAA allotment PDFs and publish a privacy-aware student directory."
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
