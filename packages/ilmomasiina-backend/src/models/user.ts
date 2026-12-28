import { DataTypes, Model, Optional, Sequelize } from "sequelize";

export interface UserAttributes {
  id: number;
  email: string;
  /** Password hash. `null` for users that can only log in via OIDC. */
  password: string | null;
  /** Issuer (`iss` claim) of the linked OIDC identity. `null` if the user has never logged in via OIDC. */
  oidcIssuer: string | null;
  /** Subject identifier (`sub` claim) from the OIDC provider. `null` if the user has never logged in via OIDC. */
  oidcSubject: string | null;
}

export interface UserCreationAttributes extends Optional<
  UserAttributes,
  "id" | "password" | "oidcIssuer" | "oidcSubject"
> {}

export class User extends Model<UserAttributes, UserCreationAttributes> implements UserAttributes {
  declare id: number;
  declare email: string;
  declare password: string | null;
  declare oidcIssuer: string | null;
  declare oidcSubject: string | null;

  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

export default function setupUserModel(sequelize: Sequelize) {
  User.init(
    {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      email: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
        validate: {
          isEmail: true,
        },
      },
      password: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      oidcIssuer: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      oidcSubject: {
        type: DataTypes.STRING,
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "user",
      freezeTableName: true,
    },
  );

  return User;
}
