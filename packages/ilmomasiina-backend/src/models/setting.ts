import { DataTypes, Model, Sequelize, Transaction } from "sequelize";
import { Static, Type } from "typebox";
import Value from "typebox/value";

import {
  type AdminSettings,
  brandingKeys,
  type BrandingSettings,
  frontendSettings,
  type SettingsUpdateBody,
  settingsUpdateBody,
} from "@tietokilta/ilmomasiina-models";
import config from "../config";
import { isKnownLanguage } from "../i18n";
import { decodeDataUrl } from "../util/dataUrl";
import generateIcons from "../util/icons";
import { InvalidLanguage, InvalidTimezone } from "../util/settingsErrors";
import { isValidTimezone } from "../util/timezone";

/** Key of the row holding the admin-editable settings. */
const SETTINGS_KEY = "settings";

const generatedIcon = Type.Union([Type.String(), Type.Null()], { default: null });

/** Settings as stored in the database: the editable settings plus values derived from them on save. */
const storedSettings = Type.Object({
  ...settingsUpdateBody.properties,
  logoPath: frontendSettings.properties.logoPath,
  /** Icons generated from the favicons or logo, as data URLs. */
  generatedIcons: Type.Object(
    { ico: generatedIcon, light: generatedIcon, dark: generatedIcon, appleTouch: generatedIcon },
    { default: {} },
  ),
  /** Whether the settings have been saved by an admin. False if they are only imported from environment variables. */
  saved: Type.Boolean({ default: false }),
});

/** Settings as stored in the database. */
export type StoredSettings = Static<typeof storedSettings>;

/** Path of the logo route relative to the API root. Must match the route in routes/index.ts. */
const LOGO_PATH = "branding/logo";

/** Validates editable settings and derives the stored settings from them. Throws a 400 error for invalid settings.
 *
 * This renders the icons, which may take a while, so call it before opening a transaction.
 */
export async function prepareSettings(value: SettingsUpdateBody, saved: boolean): Promise<StoredSettings> {
  // Clean a copy, as callers may pass objects with extra properties.
  const cleaned = Value.Clean(settingsUpdateBody, Value.Clone(value));
  Value.Assert(settingsUpdateBody, cleaned);
  if (!isValidTimezone(cleaned.timezone)) {
    throw new InvalidTimezone(`Unknown time zone: ${cleaned.timezone}`);
  }
  if (!isKnownLanguage(cleaned.defaultLanguage)) {
    throw new InvalidLanguage(`Unknown language: ${cleaned.defaultLanguage}`);
  }
  const { logo } = cleaned.branding;
  return {
    ...cleaned,
    logoPath: logo && `${LOGO_PATH}?v=${decodeDataUrl(logo).hash}`,
    generatedIcons: await generateIcons(cleaned.branding),
    saved,
  };
}

export type FlatSettingsKey = keyof AdminSettings | keyof BrandingSettings;

/** Returns the names of the editable settings that differ between `a` and `b`. Branding keys are not prefixed. */
export function changedSettings(a: SettingsUpdateBody, b: SettingsUpdateBody): FlatSettingsKey[] {
  const changed: FlatSettingsKey[] = brandingKeys.filter((key) => a.branding[key] !== b.branding[key]);
  if (a.timezone !== b.timezone) changed.push("timezone");
  if (a.defaultLanguage !== b.defaultLanguage) changed.push("defaultLanguage");
  return changed;
}

export interface SettingAttributes {
  key: string;
  value: object;
}

export class Setting extends Model<SettingAttributes> implements SettingAttributes {
  declare key: string;
  declare value: object;

  /** Loads the settings. They are created on startup by `createDefaults`.
   *
   * Properties added after the row was saved are filled in from `default` annotations in the schema, and removed
   * properties are dropped. New nested objects only need `default: {}`, as their properties' defaults are applied after.
   */
  static async getStored(transaction?: Transaction): Promise<StoredSettings> {
    const row = await Setting.findByPk(SETTINGS_KEY, { transaction });
    if (!row) throw new Error("Settings are not stored, createDefaults() has not been called");
    // Value.Parse doesn't fill in defaults or drop unknown properties unless enabled globally, so do it explicitly.
    const value = Value.Clean(storedSettings, Value.Default(storedSettings, row.value));
    Value.Assert(storedSettings, value);
    return value;
  }

  /** Stores the initial settings from the environment variables, unless settings are already stored. */
  static async createDefaults(transaction?: Transaction) {
    const value = await prepareSettings(config.defaultSettings, false);
    // ON CONFLICT DO NOTHING, so that concurrently starting instances don't fail.
    await Setting.bulkCreate([{ key: SETTINGS_KEY, value }], { ignoreDuplicates: true, transaction });
  }

  /** Returns the stored settings that differ from the environment-variable defaults, if the stored settings have
   * never been saved. Changes to the variables are no longer stored in the database, so these differences would
   * be silently ignored.
   */
  static async getChangedKeysIfNeverSaved(configSettings: SettingsUpdateBody = config.defaultSettings) {
    const stored = await Setting.getStored();
    if (stored.saved) return [];
    return changedSettings(stored, configSettings);
  }

  /** Replaces the stored settings. Use `prepareSettings` to create the value. */
  static async setStored(value: StoredSettings, transaction?: Transaction) {
    await Setting.upsert({ key: SETTINGS_KEY, value }, { transaction });
  }
}

export default function setupSettingModel(sequelize: Sequelize) {
  Setting.init(
    {
      key: {
        type: DataTypes.STRING(64),
        primaryKey: true,
      },
      value: {
        type: DataTypes.JSONB,
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: "setting",
      freezeTableName: true,
      timestamps: false,
    },
  );

  return Setting;
}
