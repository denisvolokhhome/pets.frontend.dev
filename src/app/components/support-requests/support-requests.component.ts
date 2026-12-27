import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Subscription, finalize, forkJoin } from 'rxjs';
import { SupportRequest, SupportStatus } from '../../models/support';
import { SupportService } from '../../services/support.service';
import { formatShortAge } from '../../utils/format-utils';
import { SupportStatusBadgeComponent } from '../support-status-badge/support-status-badge.component';

/** All support requests, for support agents (Messages → Support). */
@Component({
  selector: 'app-support-requests',
  standalone: true,
  imports: [CommonModule, RouterLink, SupportStatusBadgeComponent],
  templateUrl: './support-requests.component.html',
  styleUrls: ['./support-requests.component.css'],
})
export class SupportRequestsComponent implements OnInit {
  @Output() openTotal = new EventEmitter<number>();

  readonly statuses: { value: SupportStatus; label: string }[] = [
    { value: 'open', label: 'Open' },
    { value: 'closed', label: 'Closed' },
  ];
  readonly pageSize = 20;
  readonly formatAge = formatShortAge;

  status: SupportStatus = 'open';
  page = 0;
  requests: SupportRequest[] = [];
  totals: Record<SupportStatus, number> | null = null;
  loading = false;
  failed = false;
  private loadSubscription?: Subscription;

  constructor(private support: SupportService) {}

  ngOnInit(): void {
    this.load();
  }

  get hasNext(): boolean {
    return !!this.totals && (this.page + 1) * this.pageSize < this.totals[this.status];
  }

  show(status: SupportStatus): void {
    this.status = status;
    this.goTo(0);
  }

  goTo(page: number): void {
    this.page = page;
    this.load();
  }

  load(): void {
    // A slower answer for the previous tab or page must not replace this one
    this.loadSubscription?.unsubscribe();
    this.loading = true;
    this.failed = false;
    const list = (status: SupportStatus) => this.support.listRequests(
      status === this.status
        ? { status, skip: this.page * this.pageSize, limit: this.pageSize }
        : { status, limit: 1 }, // only its total, for the counter
    );
    this.loadSubscription = forkJoin({ open: list('open'), closed: list('closed') })
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: lists => {
          // The page emptied meanwhile (requests were closed or reopened): show the last one that is left
          if (this.page > 0 && !lists[this.status].requests.length) {
            const left = Math.ceil(lists[this.status].total / this.pageSize);
            this.goTo(Math.max(0, Math.min(this.page, left) - 1));
            return;
          }
          this.requests = lists[this.status].requests;
          this.totals = { open: lists.open.total, closed: lists.closed.total };
          this.openTotal.emit(lists.open.total);
        },
        error: () => (this.failed = true),
      });
  }
}
