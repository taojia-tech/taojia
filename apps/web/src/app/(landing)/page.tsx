import type { Metadata } from "next";
import { Landing } from "@/components/labs/Landing";

export const metadata: Metadata = {
  title: "Noomo Labs — immersive digital experiences",
  description:
    "A creative space showcasing groundbreaking projects that blend creativity and technology: XR, AR, AI and 3D.",
};

export default function LabsPage() {
  return <Landing />;
}