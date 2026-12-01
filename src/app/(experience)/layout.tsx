import { Instrument_Serif } from "next/font/google";

const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-serif", display: "swap" });

/** The immersive story site: no shop chrome, its own dark canvas. */
export default function ExperienceLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${serif.variable} contents`}>{children}</div>;
}
