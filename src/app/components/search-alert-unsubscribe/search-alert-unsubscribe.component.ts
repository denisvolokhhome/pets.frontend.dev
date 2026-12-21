import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { SearchAlertService } from 'src/app/services/search-alert.service';
import { AuthService } from 'src/app/services/auth.service';

/**
 * /search-alerts/unsubscribe?token=… — the "Cancel this alert" link in alert emails.
 * Works without signing in. The token is POSTed by the page, never on a plain GET,
 * so mail scanners that open links do not cancel alerts.
 */
@Component({
  selector: 'app-search-alert-unsubscribe',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './search-alert-unsubscribe.component.html',
  styleUrls: ['./search-alert-unsubscribe.component.css'],
})
export class SearchAlertUnsubscribeComponent implements OnInit {
  state: 'working' | 'done' | 'invalid' | 'error' = 'working';
  description = '';
  private token = '';

  constructor(
    private route: ActivatedRoute,
    private searchAlertService: SearchAlertService,
    private cdr: ChangeDetectorRef,
    public authService: AuthService,
  ) {}

  ngOnInit(): void {
    this.token = this.route.snapshot.queryParamMap.get('token') ?? '';
    this.unsubscribe();
  }

  unsubscribe(): void {
    if (!this.token) {
      this.state = 'invalid';
      return;
    }
    this.state = 'working';
    this.searchAlertService.unsubscribe(this.token).subscribe({
      next: res => {
        this.description = res.description;
        this.state = 'done';
        this.cdr.detectChanges();
      },
      error: err => {
        // 404: a bad token, or the alert was deleted (so it is cancelled either way)
        this.state = err?.status === 404 ? 'invalid' : 'error';
        this.cdr.detectChanges();
      },
    });
  }
}
