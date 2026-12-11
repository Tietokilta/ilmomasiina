import { Static, Type } from "typebox";

import { PrereleaseType, UpdateCheckError } from "../../enum";
import { Nullable } from "../utils";

export const healthResponse = Type.Object({
  currentVersion: Type.String({
    description: "The version of Ilmomasiina currently running.",
  }),
  prerelease: Nullable(Type.Enum(PrereleaseType), {
    description: "Indicates a prerelease version of Ilmomasiina is running.",
  }),
  updateCheckError: Nullable(Type.Enum(UpdateCheckError), {
    description: "Indicates an error occurred during the last version check.",
  }),
  updateAvailable: Nullable(Type.String(), {
    description: "Indicates a new release of Ilmomasiina is available.",
  }),
  mysql: Type.Boolean({
    description: "Indicates the server is using a MySQL or MariaDB database.",
  }),
});

export type HealthResponse = Static<typeof healthResponse>;
