import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, provideRouter } from '@angular/router';
import { AuthService, User } from '../services/auth.service';
import { routes } from '../app.routes';
import { operatorGuard } from './operator.guard';

describe('operatorGuard', () => {
  let user: Pick<User, 'role'> | null;

  beforeEach(() => {
    user = { role: 'OPERADOR' };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { currentUser: () => user } },
      ],
    });
  });

  function check(url: string) {
    return TestBed.runInInjectionContext(() =>
      operatorGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    );
  }

  it('protects all private child routes', () => {
    expect(routes.find((route) => route.path === '')?.canActivateChild).toContain(operatorGuard);
  });

  it.each(['/pos', '/orders', '/whatsapp', '/whatsapp/session-123', '/orders?status=PENDING'])(
    'allows operational route %s',
    (url) => expect(check(url)).toBe(true),
  );

  it.each([
    '/dashboard', '/catalog/products', '/catalog/categories', '/catalog/kits',
    '/customers', '/exchanges', '/fiscal/documents', '/settings', '/pos-other',
  ])('redirects employee away from %s', (url) => {
    expect(check(url)).toEqual(TestBed.inject(Router).createUrlTree(['/pos']));
  });

  it('keeps administrator access', () => {
    user = { role: 'ADMIN' };
    expect(check('/settings')).toBe(true);
  });

  it('requires an authenticated user', () => {
    user = null;
    expect(check('/pos')).toEqual(TestBed.inject(Router).createUrlTree(['/login']));
  });
});
