// Import via full path to reduce entry chunk size (by not importing entire ilmomasiina-client).
import componentsEn from "@tietokilta/ilmomasiina-client/dist/locales/en.json";
import componentsFi from "@tietokilta/ilmomasiina-client/dist/locales/fi.json";
import frontendEn from "./en.json";
import frontendFi from "./fi.json";

const fi = { ...componentsFi, ...frontendFi } as const;
const en = { ...componentsEn, ...frontendEn } as const;

// Ensure we generate typescript errors if the keys don't match exactly.
fi satisfies typeof en;
en satisfies typeof fi;

export const i18nResources = { fi, en } as const;

// Declare the default NS. This is explicit because it factors into ParseKeys via i18next.d.ts,
// which would get too complex if declared via keyof typeof.
export const defaultNS = ["frontend", "public"] as const;
export type NS = (typeof defaultNS)[number];

// Ensure we generate typescript errors if the namespaces don't match exactly.
"" as keyof typeof fi satisfies NS;
"" as NS satisfies keyof typeof fi;
