import { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import { FastifyInstance } from "fastify";
import { Type } from "typebox";

import * as schema from "@tietokilta/ilmomasiina-models";
import { addLogEventHook } from "../auditlog";
import getRawBody from "../util/rawBody";
import getAuditLogItems from "./admin/auditlog/getAuditLogs";
import getCategoriesList from "./admin/categories/getCategoriesList";
import createEvent from "./admin/events/createEvent";
import deleteEvent from "./admin/events/deleteEvent";
import updateEvent from "./admin/events/updateEvent";
import updateSettings from "./admin/settings/updateSettings";
import checkSlugAvailability from "./admin/slugs/checkSlugAvailability";
import changePassword from "./admin/users/changePassword";
import createInitialUser from "./admin/users/createInitialUser";
import deleteUser from "./admin/users/deleteUser";
import inviteUser from "./admin/users/inviteUser";
import listUsers from "./admin/users/listUsers";
import resetPassword from "./admin/users/resetPassword";
import { adminLogin, renewAdminToken, requireAdmin } from "./authentication/adminLogin";
import { createOidcSession, handleOidcCallback, requireOidcEnabled, startOidcLogin } from "./authentication/oidcLogin";
import { sendAppleTouchIcon, sendFaviconDark, sendFaviconIco, sendFaviconLight, sendLogo } from "./branding";
import { getEventDetailsForAdmin, getEventDetailsForUser } from "./events/getEventDetails";
import { getEventsListForAdmin, getEventsListForUser } from "./events/getEventsList";
import { sendICalFeed } from "./ical";
import completePayment from "./payment/completePayment";
import startPayment from "./payment/startPayment";
import stripeWebhook from "./payment/webhook";
import { getSettings } from "./settings/getSettings";
import createSignup from "./signups/createNewSignup";
import { deleteSignupAsAdmin, deleteSignupAsUser } from "./signups/deleteSignup";
import { requireValidEditToken } from "./signups/editTokens";
import getSignupForEdit from "./signups/getSignupForEdit";
import { createSignupAsAdmin, updateSignupAsAdmin, updateSignupAsUser } from "./signups/updateSignup";

const errorResponses = {
  "4XX": schema.errorResponse,
  "5XX": schema.errorResponse,
};

/** Setup admin routes (prefixed with '/admin') */
async function setupAdminRoutes(fastifyInstance: FastifyInstance) {
  // Add session validation hook:
  // All the following routes require a valid session. The route functions are called only if the session is valid.
  // For invalid sessions, the hook automatically responds with a proper error response.
  requireAdmin(fastifyInstance.adminSession, fastifyInstance);

  const server = fastifyInstance.withTypeProvider<TypeBoxTypeProvider>();

  /** Routes for categories */
  server.get(
    "/categories",
    {
      schema: {
        response: {
          ...errorResponses,
          200: schema.categoriesResponse,
        },
      },
    },
    getCategoriesList,
  );

  /** Admin routes for events */
  server.post<{ Body: schema.EventCreateBody }>(
    "/events",
    {
      schema: {
        body: schema.eventCreateBody,
        response: {
          ...errorResponses,
          201: schema.adminEventResponse,
        },
      },
    },
    createEvent,
  );

  server.get(
    "/events",
    {
      schema: {
        querystring: schema.eventListQuery,
        response: {
          ...errorResponses,
          200: schema.adminEventListResponse,
        },
      },
    },
    getEventsListForAdmin,
  );

  server.get<{ Params: schema.AdminEventPathParams }>(
    "/events/:id",
    {
      schema: {
        params: schema.adminEventPathParams,
        response: {
          ...errorResponses,
          200: schema.adminEventResponse,
        },
      },
    },
    getEventDetailsForAdmin,
  );

  server.patch<{
    Params: schema.AdminEventPathParams;
    Body: schema.EventUpdateBody;
  }>(
    "/events/:id",
    {
      schema: {
        params: schema.adminEventPathParams,
        body: schema.eventUpdateBody,
        response: {
          ...errorResponses,
          200: schema.adminEventResponse,
          409: Type.Union([schema.editConflictError, schema.wouldMoveSignupsToQueueError, schema.errorResponse]),
        },
      },
    },
    updateEvent,
  );

  server.delete<{ Params: schema.AdminEventPathParams }>(
    "/events/:id",
    {
      schema: {
        params: schema.adminEventPathParams,
        response: {
          ...errorResponses,
          204: Type.Null(),
        },
      },
    },
    deleteEvent,
  );

  /** Admin routes for signups */
  server.post<{
    Params: schema.SignupPathParams;
    Body: schema.AdminSignupCreateBody;
  }>(
    "/signups",
    {
      schema: {
        body: schema.adminSignupCreateBody,
        response: {
          ...errorResponses,
          200: schema.adminSignupSchema,
          400: Type.Union([schema.signupValidationError, schema.errorResponse]),
        },
      },
    },
    createSignupAsAdmin,
  );

  server.patch<{
    Params: schema.SignupPathParams;
    Body: schema.AdminSignupUpdateBody;
  }>(
    "/signups/:id",
    {
      schema: {
        params: schema.signupPathParams,
        body: schema.adminSignupUpdateBody,
        response: {
          ...errorResponses,
          200: schema.adminSignupSchema,
          400: Type.Union([schema.signupValidationError, schema.errorResponse]),
        },
      },
    },
    updateSignupAsAdmin,
  );

  server.delete<{ Params: schema.SignupPathParams }>(
    "/signups/:id",
    {
      schema: {
        params: schema.signupPathParams,
        response: {
          ...errorResponses,
          204: Type.Null(),
        },
      },
    },
    deleteSignupAsAdmin,
  );

  /** Admin routes for event slugs */
  server.get<{ Params: schema.CheckSlugParams }>(
    "/slugs/:slug",
    {
      schema: {
        params: schema.checkSlugParams,
        response: {
          ...errorResponses,
          200: schema.checkSlugResponse,
        },
      },
    },
    checkSlugAvailability,
  );

  /** Admin routes for audit logs */
  server.get<{ Querystring: schema.AuditLoqQuery }>(
    "/auditlog",
    {
      schema: {
        querystring: schema.auditLoqQuery,
        response: {
          ...errorResponses,
          200: schema.auditLogResponse,
        },
      },
    },
    getAuditLogItems,
  );

  /** Admin routes for settings */
  server.get(
    "/settings",
    {
      schema: {
        response: {
          ...errorResponses,
          200: schema.adminSettings,
        },
      },
    },
    getSettings,
  );

  server.put<{ Body: schema.SettingsUpdateBody }>(
    "/settings",
    {
      // Allow larger bodies than the default, as the body may contain a logo and favicons.
      bodyLimit: 2 * 1024 * 1024, // 2MB
      schema: {
        body: schema.settingsUpdateBody,
        response: {
          ...errorResponses,
          200: schema.adminSettings,
        },
      },
    },
    updateSettings,
  );

  /** Admin routes for user management */
  server.get(
    "/users",
    {
      schema: {
        response: {
          ...errorResponses,
          200: schema.userListResponse,
        },
      },
    },
    listUsers,
  );

  server.post<{ Body: schema.UserInviteSchema }>(
    "/users",
    {
      schema: {
        body: schema.userInviteSchema,
        response: {
          ...errorResponses,
          201: schema.userSchema,
        },
      },
    },
    inviteUser,
  );

  server.delete<{ Params: schema.UserPathParams }>(
    "/users/:id",
    {
      schema: {
        params: schema.userPathParams,
        response: {
          ...errorResponses,
          204: Type.Null(),
        },
      },
    },
    deleteUser,
  );

  server.post(
    "/users/:id/resetpassword",
    {
      schema: {
        params: schema.userPathParams,
        response: {
          ...errorResponses,
          204: Type.Null(),
        },
      },
    },
    resetPassword,
  );
  server.post(
    "/users/self/changepassword",
    {
      schema: {
        body: schema.userChangePasswordSchema,
        response: {
          ...errorResponses,
          204: Type.Null(),
        },
      },
    },
    changePassword,
  );
}

async function setupPublicRoutes(fastifyInstance: FastifyInstance) {
  const server = fastifyInstance.withTypeProvider<TypeBoxTypeProvider>();

  // Routes that require a signup edit token

  server.get<{ Params: schema.SignupPathParams }>(
    "/signups/:id",
    {
      schema: {
        params: schema.signupPathParams,
        response: {
          ...errorResponses,
          200: schema.signupForEditResponse,
        },
      },
      // Require valid edit token:
      preHandler: requireValidEditToken,
    },
    getSignupForEdit,
  );

  server.patch<{
    Params: schema.SignupPathParams;
    Body: schema.SignupUpdateBody;
  }>(
    "/signups/:id",
    {
      schema: {
        params: schema.signupPathParams,
        body: schema.signupUpdateBody,
        response: {
          ...errorResponses,
          200: schema.signupUpdateResponse,
          400: Type.Union([schema.signupValidationError, schema.errorResponse]),
        },
      },
      // Require valid edit token:
      preHandler: requireValidEditToken,
    },
    updateSignupAsUser,
  );

  server.delete<{ Params: schema.SignupPathParams }>(
    "/signups/:id",
    {
      schema: {
        params: schema.signupPathParams,
        response: {
          ...errorResponses,
          204: Type.Null(),
        },
      },
      // Require valid edit token:
      preHandler: requireValidEditToken,
    },
    deleteSignupAsUser,
  );

  server.post<{ Params: schema.SignupPathParams }>(
    "/signups/:id/payment/start",
    {
      schema: {
        params: schema.signupPathParams,
        response: {
          ...errorResponses,
          200: schema.startPaymentResponse,
        },
      },
      // Require valid edit token:
      preHandler: requireValidEditToken,
    },
    startPayment,
  );

  server.post<{ Params: schema.SignupPathParams }>(
    "/signups/:id/payment/complete",
    {
      schema: {
        params: schema.signupPathParams,
        response: {
          ...errorResponses,
          200: schema.signupForEditResponse,
        },
      },
      // Require valid edit token:
      preHandler: requireValidEditToken,
    },
    completePayment,
  );

  // Stripe webhook
  server.post(
    "/stripe/webhook",
    {
      bodyLimit: 1048576, // 1MB limit
      preParsing: getRawBody, // Keep raw body for signature verification
    },
    stripeWebhook,
  );

  // Admin session management routes

  server.post<{ Body: schema.AdminLoginBody }>(
    "/authentication",
    {
      schema: {
        body: schema.adminLoginBody,
        response: {
          ...errorResponses,
          201: schema.adminLoginResponse,
        },
      },
    },
    adminLogin,
  );

  server.post(
    "/authentication/renew",
    {
      schema: {
        response: {
          ...errorResponses,
          201: schema.adminLoginResponse,
        },
      },
    },
    renewAdminToken,
  );

  // OIDC login routes

  server.get("/users/oidc/login", { onRequest: requireOidcEnabled }, startOidcLogin);

  server.get("/users/oidc/callback", { onRequest: requireOidcEnabled }, handleOidcCallback);

  server.post(
    "/users/oidc/session",
    {
      schema: {
        response: {
          ...errorResponses,
          200: schema.adminLoginResponse,
        },
      },
      onRequest: requireOidcEnabled,
    },
    createOidcSession,
  );

  // Public routes for events

  server.get<{ Querystring: schema.EventListQuery }>(
    "/events",
    {
      schema: {
        querystring: schema.eventListQuery,
        response: {
          ...errorResponses,
          200: schema.userEventListResponse,
        },
      },
    },
    getEventsListForUser,
  );

  server.get<{ Params: schema.UserEventPathParams }>(
    "/events/:slug",
    {
      schema: {
        params: schema.userEventPathParams,
        response: {
          ...errorResponses,
          200: schema.userEventResponse,
        },
      },
    },
    getEventDetailsForUser,
  );

  // Public route for signup creation
  server.post<{ Body: schema.SignupCreateBody }>(
    "/signups",
    {
      schema: {
        body: schema.signupCreateBody,
        response: {
          ...errorResponses,
          201: schema.signupCreateResponse,
        },
      },
    },
    createSignup,
  );

  // Public route for iCal feed
  server.get("/ical", {}, sendICalFeed);

  // Public route for settings
  server.get(
    "/settings",
    {
      schema: {
        response: {
          ...errorResponses,
          // Users only get frontend-relevant settings, the serializer drops the rest.
          200: schema.frontendSettings,
        },
      },
    },
    getSettings,
  );

  // Public routes for branding images
  const imageRouteOptions = {
    schema: { querystring: Type.Object({ v: Type.Optional(Type.String()) }) },
  };
  server.get("/branding/logo", imageRouteOptions, sendLogo);
  server.get("/branding/favicon.ico", imageRouteOptions, sendFaviconIco);
  server.get("/branding/favicon.png", imageRouteOptions, sendFaviconLight);
  server.get("/branding/favicon-dark.png", imageRouteOptions, sendFaviconDark);
  server.get("/branding/apple-touch-icon.png", imageRouteOptions, sendAppleTouchIcon);

  // Public route for initial admin user creation
  server.post<{ Body: schema.UserCreateSchema }>(
    "/users",
    {
      schema: {
        body: schema.userCreateSchema,
        response: {
          ...errorResponses,
          201: schema.adminLoginResponse,
        },
      },
    },
    createInitialUser,
  );
}

export default async function setupRoutes(instance: FastifyInstance): Promise<void> {
  addLogEventHook(instance);

  await instance.register(setupAdminRoutes, { prefix: "/admin" });
  await instance.register(setupPublicRoutes, { prefix: undefined });
}
