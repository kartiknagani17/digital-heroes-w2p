import type { Metadata } from "next";
import { ImmersiveSite } from "@/components/immersive/site";

export const metadata: Metadata = {
  title: { absolute: "Digital Heroes — We print heroes" },
  description: "A print house for the people who make things happen. Labels, race numbers, MTB boards, stamps, trophies and laser-cut work — designed, proofed and printed online.",
};

export default function Page() {
  return <ImmersiveSite />;
}
