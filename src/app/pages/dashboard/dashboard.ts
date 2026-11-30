import { DatePipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { finalize, map, Observable, tap, timer } from 'rxjs';

import { TranslatePipe } from '../../i18n/translate.pipe';
import {
  DashboardData,
  DashboardService,
  MostOrdered,
  OrderTicket,
  Reservation,
  RestaurantInfo,
} from '../../services/dashboard-service/dashboard-service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
  imports: [TranslatePipe, DatePipe],
})
export class Dashboard implements OnInit {
  date = new Date();

  private readonly router = inject(Router);
  private readonly dashboardService = inject(DashboardService);

  restaurantInfo = signal<RestaurantInfo[]>([]);
  orderTickets = signal<OrderTicket[]>([]);
  tonightReservations = signal<Reservation[]>([]);
  mostOrdered = signal<MostOrdered[]>([]);

  readonly savingOrderIds = signal<number[]>([]);

  private readonly now = toSignal(timer(0, 1000).pipe(map(() => Date.now())), {
    initialValue: Date.now(),
  });

  ngOnInit(): void {
    this.loadDashboard();
  }

  private loadDashboard(): void {
    this.dashboardService.getDashboard().subscribe({
      next: (data: DashboardData) => {
        this.updateDashboardSummary(data);
        this.orderTickets.set(data.ordertickets ?? []);
        this.tonightReservations.set(data.tonightreservations ?? []);
      },
      error: (error) => {
        alert(error.error?.message ?? error.message);
      },
    });
  }

  advanceOrderStatus(orderId: number): void {
    this.saveOrder(orderId, this.dashboardService.advanceOrderStatus(orderId));
  }

  cancelOrder(orderId: number): void {
    const cancellationRequest = this.dashboardService
      .cancelOrder(orderId)
      .pipe(tap(() => this.refreshDashboardSummary()));

    this.saveOrder(orderId, cancellationRequest);
  }

  private saveOrder(orderId: number, updateRequest: Observable<OrderTicket>): void {
    if (this.savingOrderIds().includes(orderId)) {
      return;
    }

    this.savingOrderIds.update((pendingIds) => [...pendingIds, orderId]);

    updateRequest
      .pipe(
        finalize(() => {
          this.savingOrderIds.update((pendingIds) =>
            pendingIds.filter((pendingOrderId) => pendingOrderId !== orderId),
          );
        }),
      )
      .subscribe({
        next: (updatedOrder) => {
          this.replaceOrderInList(updatedOrder);
        },
        error: (error) => alert(error.error?.message ?? 'Could not update the order.'),
      });
  }

  private replaceOrderInList(updatedOrder: OrderTicket): void {
    this.orderTickets.update((orders) =>
      orders.map((order) => (order.id === updatedOrder.id ? updatedOrder : order)),
    );
  }

  private refreshDashboardSummary(): void {
    this.dashboardService.getDashboard().subscribe({
      next: (data: DashboardData) => {
        this.updateDashboardSummary(data);
      },
      error: (error) => {
        alert(error.error?.message ?? 'Could not refresh dashboard sales.');
      },
    });
  }

  private updateDashboardSummary(data: DashboardData): void {
    this.restaurantInfo.set(data.restaurantinfo ?? []);
    this.mostOrdered.set(data.mostordered ?? []);
  }

  barWidth(quantity: number): number {
    const maxQuantity = Math.max(...this.mostOrdered().map((dish) => dish.quantity), 1);

    return (quantity / maxQuantity) * 100;
  }

  navigateToNewOrder(): void {
    this.router.navigateByUrl('/layout/orders/new-order');
  }

  readyTimeLabel(order: OrderTicket): string {
    if (!order.readyAt) {
      return order.readytime ? `Estimated prep: ${order.readytime}` : '—';
    }

    const minutes = Math.ceil((Date.parse(order.readyAt) - this.now()) / 60_000);

    return minutes > 0 ? `Ready in about ${minutes} min` : 'Estimated ready time reached';
  }

  get isWeekend(): boolean {
    const day = new Date().getDay();

    return day === 5 || day === 6;
  }
}
