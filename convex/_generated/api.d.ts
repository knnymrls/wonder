/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as arch from "../arch.js";
import type * as articles from "../articles.js";
import type * as crons from "../crons.js";
import type * as dailyCron from "../dailyCron.js";
import type * as dailyTrigger from "../dailyTrigger.js";
import type * as delivery from "../delivery.js";
import type * as email from "../email.js";
import type * as eval from "../eval.js";
import type * as feedback from "../feedback.js";
import type * as generation from "../generation.js";
import type * as http from "../http.js";
import type * as interests from "../interests.js";
import type * as model_analytics from "../model/analytics.js";
import type * as model_articleValidators from "../model/articleValidators.js";
import type * as model_streak from "../model/streak.js";
import type * as model_users from "../model/users.js";
import type * as previewSessions from "../previewSessions.js";
import type * as pricing from "../pricing.js";
import type * as profiles from "../profiles.js";
import type * as push from "../push.js";
import type * as pushSubscriptions from "../pushSubscriptions.js";
import type * as rateLimits from "../rateLimits.js";
import type * as seed from "../seed.js";
import type * as stripe from "../stripe.js";
import type * as subscriptions from "../subscriptions.js";
import type * as trialReminders from "../trialReminders.js";
import type * as users from "../users.js";
import type * as validators from "../validators.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  arch: typeof arch;
  articles: typeof articles;
  crons: typeof crons;
  dailyCron: typeof dailyCron;
  dailyTrigger: typeof dailyTrigger;
  delivery: typeof delivery;
  email: typeof email;
  eval: typeof eval;
  feedback: typeof feedback;
  generation: typeof generation;
  http: typeof http;
  interests: typeof interests;
  "model/analytics": typeof model_analytics;
  "model/articleValidators": typeof model_articleValidators;
  "model/streak": typeof model_streak;
  "model/users": typeof model_users;
  previewSessions: typeof previewSessions;
  pricing: typeof pricing;
  profiles: typeof profiles;
  push: typeof push;
  pushSubscriptions: typeof pushSubscriptions;
  rateLimits: typeof rateLimits;
  seed: typeof seed;
  stripe: typeof stripe;
  subscriptions: typeof subscriptions;
  trialReminders: typeof trialReminders;
  users: typeof users;
  validators: typeof validators;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
