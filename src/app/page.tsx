import { redirect } from "next/navigation";

/** No landing page: the app opens straight into the Attack Library. */
export default function Root() {
  redirect("/library");
}
