import { DataTypes, Model, Sequelize, Transaction } from "sequelize";
import Value from "typebox/value";

import { type SettingsUpdateBody, settingsUpdateBody } from "@tietokilta/ilmomasiina-models";
import config from "../config";

/** Key of the row holding the admin-editable settings. */
const SETTINGS_KEY = "settings";

/** Admin-editable settings, as stored. */
export type StoredSettings = SettingsUpdateBody;

/** Returns the values used for settings that are not stored, from the server configuration. */
export function getSettingDefaults(): StoredSettings {
  return {
    branding: {
      ...config.branding,
      headerTitleShort: config.branding.headerTitleShort || config.branding.headerTitle,
      brandColor: null,
      secondaryColor: null,
      successColor: null,
      warningColor: null,
      dangerColor: null,
      mutedColor: null,
      logo: null,
      favicon: null,
    },
    timezone: config.timezone,
    defaultLanguage: config.defaultLanguage,
  };
}

export interface SettingAttributes {
  key: string;
  value: object;
}

export class Setting extends Model<SettingAttributes> implements SettingAttributes {
  declare key: string;
  declare value: object;

  /** Loads the settings, or the server configuration defaults if none are stored.
   *
   * Properties added after the row was saved are filled in from `default` annotations in the schema, and removed
   * properties are dropped. New nested objects only need `default: {}`, as their properties' defaults are applied after.
   */
  static async getStored(transaction?: Transaction): Promise<StoredSettings> {
    const row = await Setting.findByPk(SETTINGS_KEY, { transaction });
    // TODO: throw, these should be imported on startup.
    if (!row) return getSettingDefaults();
    // Value.Parse doesn't fill in defaults or drop unknown properties unless enabled globally, so do it explicitly.
    const value = Value.Clean(settingsUpdateBody, Value.Default(settingsUpdateBody, row.value));
    Value.Assert(settingsUpdateBody, value);
    return value;
  }

  /** Validates and replaces the stored settings. */
  static async setStored(value: StoredSettings, transaction?: Transaction) {
    // Clean a copy, as callers may pass objects with extra properties.
    const cleaned = Value.Clean(settingsUpdateBody, Value.Clone(value));
    Value.Assert(settingsUpdateBody, cleaned);
    await Setting.upsert({ key: SETTINGS_KEY, value: cleaned }, { transaction });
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
