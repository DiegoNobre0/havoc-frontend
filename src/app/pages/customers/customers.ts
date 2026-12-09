import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { LucideAngularModule } from 'lucide-angular';
import { NgxMaskDirective } from 'ngx-mask';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { ConfirmDialogComponent } from '../../components/confirm-dialog/confirm-dialog';
import { AuthService } from '../../services/auth.service';
import {
  CustomerDetail,
  CustomerListItem,
  CustomersService,
} from '../../services/customers.service';

@Component({
  selector: 'app-customers',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, LucideAngularModule, NgxMaskDirective],
  templateUrl: './customers.html',
  styleUrl: './customers.scss',
})
export class Customers implements OnInit {
  private readonly customersService = inject(CustomersService);
  private readonly authService = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly customers = signal<CustomerListItem[]>([]);
  readonly selectedCustomer = signal<CustomerDetail | null>(null);
  readonly isLoading = signal(true);
  readonly isDetailLoading = signal(false);
  readonly isDetailOpen = signal(false);
  readonly isFormOpen = signal(false);
  readonly editingCustomerId = signal<string | null>(null);
  readonly isSaving = signal(false);
  readonly currentPage = signal(1);
  readonly totalPages = signal(1);
  readonly totalItems = signal(0);
  readonly pageSize = 20;

  readonly searchControl = new FormControl('', { nonNullable: true });

  readonly customerForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    phone: [''],
    cpf: [''],
    email: ['', [Validators.email]],
    street: [''],
    number: [''],
    complement: [''],
    neighborhood: [''],
    city: ['Camaçari'],
    state: ['BA'],
    reference: [''],
    notes: [''],
  });

  readonly isAdmin = () => this.authService.currentUser()?.role === 'ADMIN';
  readonly canEdit = () => this.authService.currentUser()?.role !== 'VISUALIZADOR';

  ngOnInit(): void {
    this.searchControl.valueChanges
      .pipe(debounceTime(320), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.currentPage.set(1);
        this.loadCustomers();
      });

    this.loadCustomers();
  }

  loadCustomers(): void {
    this.isLoading.set(true);
    this.customersService
      .list({
        page: this.currentPage(),
        limit: this.pageSize,
        search: this.searchControl.value,
      })
      .subscribe({
        next: (response) => {
          this.customers.set(response.data);
          this.totalItems.set(response.meta.total);
          this.totalPages.set(Math.max(1, response.meta.totalPages));
          this.isLoading.set(false);
        },
        error: () => {
          this.isLoading.set(false);
          this.snackBar.open('Não foi possível carregar os clientes.', 'Fechar', {
            duration: 4000,
            panelClass: ['havoc-snackbar-error'],
          });
        },
      });
  }

  changePage(page: number): void {
    if (page < 1 || page > this.totalPages() || page === this.currentPage()) return;
    this.currentPage.set(page);
    this.loadCustomers();
  }

  openCreateModal(): void {
    this.editingCustomerId.set(null);
    this.customerForm.reset({
      name: '',
      phone: '',
      cpf: '',
      email: '',
      street: '',
      number: '',
      complement: '',
      neighborhood: '',
      city: 'Camaçari',
      state: 'BA',
      reference: '',
      notes: '',
    });
    this.isFormOpen.set(true);
  }

  openEditModal(customer: CustomerListItem | CustomerDetail): void {
    this.editingCustomerId.set(customer.id);
    this.customersService.getById(customer.id).subscribe({
      next: (detail) => {
        this.customerForm.reset({
          name: detail.name,
          phone: detail.phone ?? '',
          cpf: detail.cpf ?? '',
          email: detail.email ?? '',
          street: detail.street ?? '',
          number: detail.number ?? '',
          complement: detail.complement ?? '',
          neighborhood: detail.neighborhood ?? '',
          city: detail.city ?? 'Camaçari',
          state: detail.state ?? 'BA',
          reference: detail.reference ?? '',
          notes: detail.notes ?? '',
        });
        this.isFormOpen.set(true);
      },
      error: () => {
        this.snackBar.open('Erro ao carregar dados do cliente.', 'Fechar', {
          duration: 3500,
          panelClass: ['havoc-snackbar-error'],
        });
      },
    });
  }

  closeFormModal(): void {
    this.isFormOpen.set(false);
  }

  saveCustomer(): void {
    if (this.customerForm.invalid || this.isSaving()) {
      this.customerForm.markAllAsTouched();
      return;
    }

    const raw = this.customerForm.getRawValue();
    this.isSaving.set(true);
    const id = this.editingCustomerId();
    const request$ = id
      ? this.customersService.update(id, raw)
      : this.customersService.create(raw);

    request$.subscribe({
      next: () => {
        this.isSaving.set(false);
        this.isFormOpen.set(false);
        this.loadCustomers();
        if (id && this.isDetailOpen() && this.selectedCustomer()?.id === id) {
          this.openDetails(id);
        }
        this.snackBar.open(
          id ? 'Cliente atualizado com sucesso.' : 'Cliente cadastrado com sucesso.',
          'Fechar',
          { duration: 3000, panelClass: ['havoc-snackbar-success'] },
        );
      },
      error: (err) => {
        this.isSaving.set(false);
        const msg = err?.error?.message || 'Não foi possível salvar o cliente.';
        this.snackBar.open(msg, 'Fechar', {
          duration: 4000,
          panelClass: ['havoc-snackbar-error'],
        });
      },
    });
  }

  openDetails(customerId: string): void {
    this.isDetailOpen.set(true);
    this.isDetailLoading.set(true);
    this.selectedCustomer.set(null);

    this.customersService.getById(customerId).subscribe({
      next: (detail) => {
        this.selectedCustomer.set(detail);
        this.isDetailLoading.set(false);
      },
      error: () => {
        this.isDetailLoading.set(false);
        this.isDetailOpen.set(false);
        this.snackBar.open('Erro ao carregar histórico do cliente.', 'Fechar', {
          duration: 3500,
          panelClass: ['havoc-snackbar-error'],
        });
      },
    });
  }

  closeDetails(): void {
    this.isDetailOpen.set(false);
    this.selectedCustomer.set(null);
  }

  confirmDelete(customer: CustomerListItem): void {
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: 'Remover cliente',
        message: `Deseja remover "${customer.name}" da base de clientes? Os pedidos antigos serão mantidos.`,
        confirmText: 'Remover',
        cancelText: 'Cancelar',
        isDestructive: true,
      },
    });

    dialogRef.afterClosed().subscribe((confirmed) => {
      if (!confirmed) return;
      this.customersService.delete(customer.id).subscribe({
        next: () => {
          this.loadCustomers();
          this.snackBar.open('Cliente removido.', 'Fechar', {
            duration: 3000,
            panelClass: ['havoc-snackbar-success'],
          });
        },
        error: () => {
          this.snackBar.open('Não foi possível remover o cliente.', 'Fechar', {
            duration: 3500,
            panelClass: ['havoc-snackbar-error'],
          });
        },
      });
    });
  }

  formatCurrency(value: number): string {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
  }

  formatPhone(value: string | null): string {
    if (!value) return '—';
    const d = value.replace(/\D/g, '');
    if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return value;
  }

  formatCpf(value: string | null): string {
    if (!value) return '—';
    const d = value.replace(/\D/g, '');
    if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
    return value;
  }

  formatDate(value: string | null): string {
    if (!value) return '—';
    return new Date(value).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }

  orderStatusLabel(status: string): string {
    const map: Record<string, string> = {
      PENDING: 'Pendente',
      CONFIRMED: 'Confirmado',
      PROCESSING: 'Em preparo',
      SHIPPED: 'Enviado',
      DELIVERED: 'Entregue',
      CANCELLED: 'Cancelado',
      REFUNDED: 'Estornado',
    };
    return map[status] ?? status;
  }
}
