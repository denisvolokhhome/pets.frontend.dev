import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SearchAlert } from 'src/app/models/search-alert';
import { SearchAlertService } from 'src/app/services/search-alert.service';
import { ConfirmService } from 'src/app/services/confirm.service';
import { ToastService } from 'src/app/services/toast.service';
import { AuthService } from 'src/app/services/auth.service';

/** Settings → Search alerts: the pet seeker's saved searches, with delete. */
@Component({
  selector: 'app-search-alerts-settings',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './search-alerts-settings.component.html',
  styleUrls: ['./search-alerts-settings.component.css'],
})
export class SearchAlertsSettingsComponent implements OnInit {
  alerts: SearchAlert[] = [];
  limit = 10;
  isLoading = true;
  error: string | null = null;
  deletingId: string | null = null;

  constructor(
    private searchAlertService: SearchAlertService,
    private confirmService: ConfirmService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef,
    public authService: AuthService,
  ) {}

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading = true;
    this.error = null;
    this.searchAlertService.list().subscribe({
      next: res => {
        this.alerts = res.alerts;
        this.limit = res.limit;
        this.isLoading = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.error = 'Could not load your search alerts. Please try again.';
        this.isLoading = false;
        this.cdr.detectChanges();
      },
    });
  }

  /** The same search on the map page (the link the alert emails use). */
  searchParams(a: SearchAlert): Record<string, string | number> {
    const params: Record<string, string | number> = { view: 'offspring', radius: a.radius };
    if (a.zip_code) params['zip'] = a.zip_code;
    if (a.animal_kind) params['kind'] = a.animal_kind;
    if (a.breed_id) params['breed_id'] = a.breed_id;
    return params;
  }

  async remove(a: SearchAlert): Promise<void> {
    const ok = await this.confirmService.confirm({
      title: 'Delete this alert?',
      message: `We’ll stop emailing you about “${a.description}”.`,
      confirmText: 'Delete',
      danger: true,
    });
    if (!ok) return;
    this.deletingId = a.id;
    this.searchAlertService.delete(a.id).subscribe({
      next: () => {
        this.alerts = this.alerts.filter(x => x.id !== a.id);
        this.deletingId = null;
        this.toastService.success('Alert deleted');
        this.cdr.detectChanges();
      },
      error: err => {
        this.deletingId = null;
        if (err?.status === 404) {
          // Already gone (e.g. cancelled from an email): just drop it from the list
          this.alerts = this.alerts.filter(x => x.id !== a.id);
        } else {
          this.toastService.error('Could not delete the alert. Please try again.');
        }
        this.cdr.detectChanges();
      },
    });
  }
}
