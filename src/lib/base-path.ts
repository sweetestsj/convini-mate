export const APP_BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH ?? "/convinimate").replace(
  /\/+$/,
  ""
);

export function apiUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${APP_BASE_PATH}${normalized}`;
}

export function stripBasePath(pathname: string): string {
  if (APP_BASE_PATH && pathname.startsWith(APP_BASE_PATH)) {
    const stripped = pathname.slice(APP_BASE_PATH.length);
    return stripped.startsWith("/") ? stripped : `/${stripped}`;
  }
  return pathname || "/";
}
