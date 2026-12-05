import { useDocumentTitle } from "usehooks-ts";

import { useBranding } from "../modules/settings";

export default function useBrandedDocumentTitle(title: string | undefined) {
  const { headerTitleShort, headerTitle } = useBranding();
  const brand = headerTitleShort || headerTitle;
  useDocumentTitle(title ? `${title} - ${brand}` : brand);
}
