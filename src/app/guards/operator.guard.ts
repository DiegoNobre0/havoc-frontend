import { inject } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

/** Funcionários acessam somente as telas da operação, inclusive os detalhes do chat. */
export const operatorGuard: CanActivateChildFn = (_route, state) => {
  const user = inject(AuthService).currentUser();
  const router = inject(Router);

  if (!user) return router.createUrlTree(['/login']);
  if (user.role !== 'OPERADOR') return true;

  return /^\/(pos|orders|whatsapp)(\/|[?#]|$)/.test(state.url)
    ? true
    : router.createUrlTree(['/pos']);
};
