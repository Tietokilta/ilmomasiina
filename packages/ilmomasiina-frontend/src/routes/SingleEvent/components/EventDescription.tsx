import React, { useMemo } from "react";

import { useTranslation } from "react-i18next";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { useSingleEventContext } from "@tietokilta/ilmomasiina-client";
import LinkButton from "../../../components/LinkButton";
import useStore from "../../../modules/store";
import paths from "../../../paths";
import { useEventDateTimeFormatter } from "../../../utils/dateFormat";
import remarkAlerts, { ALERT_TYPES, RemarkAlertsOptions } from "../../../utils/remarkAlerts";

// Imported here too, as this component is also used in the editor preview.
import "../SingleEvent.scss";

const EventDescription = () => {
  const event = useSingleEventContext().localizedEvent!;
  const { preview } = useSingleEventContext();
  const loggedIn = useStore((state) => state.auth.loggedIn);
  const { t } = useTranslation();
  const eventDateFormat = useEventDateTimeFormatter();
  const alertOptions = useMemo<RemarkAlertsOptions>(
    () => ({
      titles: Object.fromEntries(
        ALERT_TYPES.map((type) => [type, t(`singleEvent.alert.${type}`)]),
      ) as RemarkAlertsOptions["titles"],
    }),
    [t],
  );

  return (
    <>
      <nav className="ilmo--title-nav">
        <h1>{event.title}</h1>
        {loggedIn && !preview && paths.hasAdmin && (
          <LinkButton variant="primary" to={paths.adminEditEvent(event.id)}>
            {t("singleEvent.editEvent")}
          </LinkButton>
        )}
      </nav>
      <div className="ilmo--event-heading">
        {event.category && (
          <p>
            <strong>{t("singleEvent.info.category")}</strong> {event.category}
          </p>
        )}
        {event.date && (
          <p>
            <strong>{event.endDate ? t("singleEvent.info.startDate") : t("singleEvent.info.date")}</strong>{" "}
            {eventDateFormat.format(new Date(event.date))}
          </p>
        )}
        {event.endDate && (
          <p>
            <strong>{t("singleEvent.info.endDate")}</strong> {eventDateFormat.format(new Date(event.endDate))}
          </p>
        )}
        {event.location && (
          <p>
            <strong>{t("singleEvent.info.location")}</strong> {event.location}
          </p>
        )}
        {event.price && (
          <p>
            <strong>{t("singleEvent.info.price")}</strong> {event.price}
          </p>
        )}
        {event.webpageUrl && (
          <p>
            <strong>{t("singleEvent.info.website")}</strong>{" "}
            <a href={event.webpageUrl} title={t("singleEvent.info.website")}>
              {event.webpageUrl}
            </a>
          </p>
        )}
        {event.facebookUrl && (
          <p>
            <strong>{t("singleEvent.info.facebookEvent")}</strong>{" "}
            <a href={event.facebookUrl} title={t("singleEvent.info.facebookEvent")}>
              {event.facebookUrl}
            </a>
          </p>
        )}
      </div>
      <div className="ilmo--event-description">
        <ReactMarkdown remarkPlugins={[remarkGfm, [remarkAlerts, alertOptions]]}>
          {event.description || ""}
        </ReactMarkdown>
      </div>
    </>
  );
};

export default EventDescription;
