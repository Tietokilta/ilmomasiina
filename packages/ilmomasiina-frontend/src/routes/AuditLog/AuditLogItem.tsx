import React from "react";

import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router";

import type { AuditLogItemSchema } from "@tietokilta/ilmomasiina-models";
import { AuditEvent } from "@tietokilta/ilmomasiina-models";
import type { TKey } from "../../i18n";
import paths from "../../paths";
import { useActionDateTimeFormatter } from "../../utils/dateFormat";

type Props = {
  item: AuditLogItemSchema;
};

const ACTION_STRINGS = {
  [AuditEvent.CREATE_EVENT]: "auditLog.description.createEvent",
  [AuditEvent.EDIT_EVENT]: "auditLog.description.editEvent",
  [AuditEvent.PUBLISH_EVENT]: "auditLog.description.publishEvent",
  [AuditEvent.UNPUBLISH_EVENT]: "auditLog.description.unpublishEvent",
  [AuditEvent.DELETE_EVENT]: "auditLog.description.deleteEvent",
  [AuditEvent.CREATE_SIGNUP]: "auditLog.description.createSignup",
  [AuditEvent.EDIT_SIGNUP]: "auditLog.description.editSignup",
  [AuditEvent.DELETE_SIGNUP]: "auditLog.description.deleteSignup",
  [AuditEvent.PROMOTE_SIGNUP]: "auditLog.description.promoteSignup",
  [AuditEvent.CREATE_USER]: "auditLog.description.createUser",
  [AuditEvent.DELETE_USER]: "auditLog.description.deleteUser",
  [AuditEvent.RESET_PASSWORD]: "auditLog.description.resetPassword",
  [AuditEvent.CHANGE_PASSWORD]: "auditLog.description.changeOwnPassword",
  [AuditEvent.LINK_USER_OIDC]: "auditLog.description.linkUserOidc",
  [AuditEvent.CHANGE_USER_EMAIL]: "auditLog.description.changeUserEmail",
  [AuditEvent.START_PAYMENT]: "auditLog.description.startPayment",
  [AuditEvent.COMPLETE_PAYMENT]: "auditLog.description.completePayment",
  [AuditEvent.EXPIRE_PAYMENT]: "auditLog.description.expirePayment",
  [AuditEvent.EDIT_SETTINGS]: "auditLog.description.editSettings",
} as const satisfies Record<AuditEvent, TKey>;

function useItemDescription(item: AuditLogItemSchema) {
  const { t } = useTranslation();
  let extra: Record<string, unknown> = {};
  try {
    extra = JSON.parse(item.extra || "") as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  switch (item.action) {
    case AuditEvent.CREATE_EVENT:
    case AuditEvent.EDIT_EVENT:
    case AuditEvent.PUBLISH_EVENT:
    case AuditEvent.UNPUBLISH_EVENT:
    case AuditEvent.DELETE_EVENT:
      return (
        <Trans t={t} i18nKey={ACTION_STRINGS[item.action]}>
          created event
          {item.eventId ? (
            <Link to={paths.adminEditEvent(item.eventId)}>{{ event: item.eventName ?? "" }}</Link>
          ) : (
            { event: item.eventName ?? "" }
          )}
        </Trans>
      );
    case AuditEvent.CREATE_SIGNUP:
    case AuditEvent.EDIT_SIGNUP:
    case AuditEvent.DELETE_SIGNUP:
    case AuditEvent.PROMOTE_SIGNUP:
    case AuditEvent.START_PAYMENT:
      return (
        <Trans t={t} i18nKey={ACTION_STRINGS[item.action]}>
          edited signup
          {{ signup: `${item.signupId} (${item.signupName})` }}
          in event
          {item.eventId ? (
            <Link to={paths.adminEditEvent(item.eventId)}>{{ event: item.eventName ?? "" }}</Link>
          ) : (
            { event: item.eventName ?? "" }
          )}
        </Trans>
      );
    case AuditEvent.COMPLETE_PAYMENT:
    case AuditEvent.EXPIRE_PAYMENT:
      return t(ACTION_STRINGS[item.action], { signup: item.signupId });
    case AuditEvent.CREATE_USER:
    case AuditEvent.DELETE_USER:
    case AuditEvent.RESET_PASSWORD:
    case AuditEvent.LINK_USER_OIDC:
      return t(ACTION_STRINGS[item.action], { user: extra.email });
    case AuditEvent.CHANGE_USER_EMAIL:
      return t(ACTION_STRINGS[item.action], { oldEmail: extra.oldEmail, email: extra.email });
    case AuditEvent.EDIT_SETTINGS:
      return t(ACTION_STRINGS[item.action], {
        changed: Array.isArray(extra.changed) ? extra.changed.join(", ") : "",
      });
    default:
      return item.action in ACTION_STRINGS
        ? t(ACTION_STRINGS[item.action])
        : t("auditLog.description.unknown", { action: item.action });
  }
}

const AuditLogItem = ({ item }: Props) => {
  const desc = useItemDescription(item);
  const actionDateFormat = useActionDateTimeFormatter();
  return (
    <tr>
      <td>{actionDateFormat.format(new Date(item.createdAt))}</td>
      <td>{item.user || "-"}</td>
      <td>{item.ipAddress || "-"}</td>
      <td>{desc}</td>
    </tr>
  );
};

export default AuditLogItem;
