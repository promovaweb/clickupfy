/**
 * Official ClickUp OpenAPI specification sources shared by catalog generation
 * and drift detection scripts.
 */

/** Published ClickUp OpenAPI specification URLs keyed by API version. */
export const API_SOURCES = {
  v2: "https://developer.clickup.com/openapi/clickup-api-v2-reference.json",
  v3: "https://developer.clickup.com/openapi/ClickUp_PUBLIC_API_V3.yaml",
} as const;

/** Supported ClickUp API versions tracked in `api/`. */
export type ApiVersion = keyof typeof API_SOURCES;

/** HTTP methods inspected in OpenAPI path items. */
export const HTTP_METHODS = ["get", "post", "put", "patch", "delete", "head", "options"] as const;

/** HTTP method name in lowercase as stored in OpenAPI path items. */
export type HttpMethod = (typeof HTTP_METHODS)[number];
