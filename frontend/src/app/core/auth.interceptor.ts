import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';
import { API_URL } from './config';

const PUBLIC = ['/auth/login/', '/auth/signup/', '/auth/refresh/'];

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(API_URL) || PUBLIC.some((p) => req.url.endsWith(p))) return next(req);
  const auth = inject(AuthService);

  const withAuth = (r: typeof req) => {
    const headers: Record<string, string> = {};
    if (auth.accessToken) headers['Authorization'] = `Bearer ${auth.accessToken}`;
    if (auth.orgId()) headers['X-Organization-Id'] = auth.orgId()!;
    return r.clone({ setHeaders: headers });
  };

  return next(withAuth(req)).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status !== 401) return throwError(() => err);
      return from(auth.refresh()).pipe(
        switchMap((ok) => {
          if (!ok) { auth.logout(); return throwError(() => err); }
          return next(withAuth(req));
        }),
      );
    }),
  );
};