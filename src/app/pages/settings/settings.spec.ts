import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import {
  LucideAngularModule,
  AlertTriangle,
  CircleCheck,
  Pencil,
  Percent,
  ReceiptText,
  Save,
  Trash2,
  Truck,
  UserPlus,
  Users,
} from 'lucide-angular';

import { Settings } from './settings';
import { AuthService } from '../../services/auth.service';
import { FiscalService, FiscalSettings } from '../../services/fiscal.service';
import { PaymentFeesService } from '../../services/payment-fees.service';
import { SettingsService } from '../../services/settings.service';

describe('Settings', () => {
  let component: Settings;
  let fixture: ComponentFixture<Settings>;
  let saveFiscalSettings: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    saveFiscalSettings = vi.fn(() =>
      of({ externalCompanyId: '1', ambiente: 2, empresa: {} as FiscalSettings['empresa'] }),
    );
    await TestBed.configureTestingModule({
      imports: [
        Settings,
        LucideAngularModule.pick({
          AlertTriangle,
          CircleCheck,
          Pencil,
          Percent,
          ReceiptText,
          Save,
          Trash2,
          Truck,
          UserPlus,
          Users,
        }),
      ],
      providers: [
        { provide: AuthService, useValue: { currentUser: () => ({ role: 'ADMIN' }) } },
        {
          provide: SettingsService,
          useValue: {
            getUsers: () => of([]),
            getShippingRules: () => of([]),
            getChatbotConfig: () => of(null),
          },
        },
        {
          provide: FiscalService,
          useValue: { getSettings: () => of(null), saveSettings: saveFiscalSettings },
        },
        {
          provide: PaymentFeesService,
          useValue: { list: () => of([]), saveBulk: () => of([]) },
        },
        { provide: MatSnackBar, useValue: { open: vi.fn() } },
        { provide: MatDialog, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Settings);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('allows the first configuration to be saved without an A1 certificate', () => {
    expect(component.isAdmin()).toBe(true);
    component.fiscalForm.patchValue({
      razao_social: 'A ALVES OLIVEIRA LTDA',
      cnpj: '66407643000162',
      crt: 1,
      logradouro: 'R FRANCISCO DRUMOND',
      numero: '10',
      bairro: 'CENTRO',
      cep: '42800063',
      nome_municipio: 'CAMACARI',
      codigo_municipio: '2905701',
      uf: 'BA',
      ambiente: 2,
    });
    component.saveFiscalSettings();

    expect(component.fiscalForm.valid).toBe(true);
    expect(component.certificateError()).toBe('');
    expect(saveFiscalSettings).toHaveBeenCalledOnce();
  });

  it('rejects certificates with an invalid extension or over 5MB', () => {
    const input = document.createElement('input');
    const invalidFile = new File(['x'], 'certificado.txt');
    Object.defineProperty(input, 'files', { configurable: true, value: [invalidFile] });
    component.selectCertificate({ target: input } as unknown as Event);
    expect(component.certificateError()).toContain('.pfx ou .p12');

    const largeFile = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'certificado.pfx');
    Object.defineProperty(input, 'files', { value: [largeFile] });
    component.selectCertificate({ target: input } as unknown as Event);
    expect(component.certificateError()).toContain('5MB');
  });

  it('shows stored CSC and certificate metadata without exposing secrets', () => {
    component.activeTab.set('fiscal');
    component.fiscalSettings.set({
      id: 'singleton',
      ambiente: 2,
      empresa: {
        has_csc: true,
        active_csc_id: '1',
        has_certificate: true,
        certificate_valid_until: '2030-05-20T12:00:00Z',
      },
    } as FiscalSettings);
    fixture.detectChanges();

    expect(component.hasStoredCsc()).toBe(true);
    expect(component.hasStoredCertificate()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Token ********');
    expect(fixture.nativeElement.textContent).toContain('Válido até');
    expect(fixture.nativeElement.textContent).not.toContain('Novo token CSC');
  });
});
