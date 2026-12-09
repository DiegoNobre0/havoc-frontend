import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Eye,
  EyeOff,
  LucideAngularModule,
  Package,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-angular';
import { of } from 'rxjs';

import { AuthService } from '../../services/auth.service';
import { Login } from './login';

describe('Login', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        Login,
        LucideAngularModule.pick({
          AlertTriangle,
          ArrowRight,
          ExternalLink,
          Eye,
          EyeOff,
          Package,
          RefreshCw,
          ShieldCheck,
          ShoppingBag,
        }),
      ],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { login: vi.fn(() => of({})) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should accept username logins like HAVOC.ADM and HAVOC.ATENDENTE', () => {
    component.loginForm.setValue({
      email: 'HAVOC.ADM',
      password: 'Password@123',
    });
    expect(component.loginForm.valid).toBe(true);

    component.loginForm.setValue({
      email: 'HAVOC.ATENDENTE',
      password: 'Password@456',
    });
    expect(component.loginForm.valid).toBe(true);
  });

  it('should reject invalid logins with spaces in the middle or fewer than 3 chars', () => {
    component.loginForm.controls.email.setValue('ab');
    expect(component.loginForm.controls.email.invalid).toBe(true);

    component.loginForm.controls.email.setValue('havoc adm');
    expect(component.loginForm.controls.email.invalid).toBe(true);
  });
});
