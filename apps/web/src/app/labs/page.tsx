import { redirect } from "next/navigation";

/** The immersive landing used to live at /labs. Keep old links working. */
export default function LabsRedirect() {
  redirect("/");
}
