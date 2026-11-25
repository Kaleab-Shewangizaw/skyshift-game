/** Non-2xx responses: malformed request, missing context, server error. */
export type ApiError = {
  status: 'error';
  message: string;
};
