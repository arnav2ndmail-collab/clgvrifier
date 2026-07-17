import { Inter } from "next/font/google";
import ThemeToggle from "./components/ThemeToggle";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap"
});

export const metadata = {
  title: "JoSAA Letter Verifier",
  description: "Verify JoSAA allotment PDFs and publish a privacy-aware student directory."
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <ThemeToggle />
        {children}
      </body>
    </html>
  );
}
