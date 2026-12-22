import { redirect } from "next/navigation";
import { contactSeo } from "@/content/locations";

/** /locations has no page of its own: the Contact us page lists every branch. */
export default function LocationsIndex() {
  redirect(contactSeo.path);
}
