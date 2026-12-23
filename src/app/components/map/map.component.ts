import { Component, Input, Output, EventEmitter, OnInit, OnDestroy, AfterViewInit, OnChanges, SimpleChanges, NgZone } from '@angular/core';
import * as L from 'leaflet';
import 'leaflet.markercluster';
import { BreederMarker, Coordinates } from '../../models/search';
import { getPetTypeIconClass } from '../../models/pet-type';

@Component({
  standalone: false,
  selector: 'app-map',
  templateUrl: './map.component.html',
  styleUrls: ['./map.component.css']
})
export class MapComponent implements OnInit, AfterViewInit, OnDestroy, OnChanges {
  @Input() center: Coordinates = { latitude: 39.8283, longitude: -98.5795 };
  @Input() markers: BreederMarker[] = [];
  @Input() radius: number = 40;
  /** Show a Contact button in marker popups */
  @Input() showContact: boolean = true;
  /** The signed-in user: their own marker gets no Contact button. */
  @Input() ownUserId: string | null | undefined = null;

  @Output() markerClick = new EventEmitter<string>();
  @Output() markerHover = new EventEmitter<string>();
  /** Contact button clicked in a marker popup; emits the marker id (user_id) */
  @Output() contactClick = new EventEmitter<string>();

  constructor(private ngZone: NgZone) {}

  private map!: L.Map;
  private markerClusterGroup!: L.MarkerClusterGroup;
  private radiusCircle?: L.Circle;
  private markerMap = new Map<string, L.Marker>();
  private isInitialized = false;

  /**
   * Create a divIcon label showing animal kind emojis for a breeder
   */
  private createAnimalKindIcon(breederMarker: BreederMarker): L.DivIcon {
    // Get unique animal kinds from the breeder's breeds
    const kinds = new Set<string>();
    breederMarker.breeder.available_breeds.forEach(b => {
      if (b.breed_kind) {
        kinds.add(b.breed_kind);
      }
    });

    // One icon per kind (paw when unknown); kinds are fixed class names, never user text
    const label = (kinds.size ? Array.from(kinds) : [''])
      .map(k => `<span class="${getPetTypeIconClass(k)}"></span>`)
      .join('');

    return L.divIcon({
      className: 'animal-kind-marker',
      html: `<div class="marker-label">${label}</div>`,
      iconSize: [40, 32],
      iconAnchor: [20, 32],
      popupAnchor: [0, -30]
    });
  }

  /**
   * Cluster badge: one round disc, the count centred in it, one size per count range.
   * The element is exactly iconSize and anchored at its centre (Leaflet's default), so the
   * disc sits on the clustered point; the CSS keeps global button rules off it.
   */
  static clusterIcon(count: number): L.DivIcon {
    const size = MapComponent.clusterSize(count);
    return L.divIcon({
      className: 'breedly-cluster',
      html: `<div class="breedly-cluster__disc"><span>${count}</span></div>`,
      iconSize: [size, size]
    });
  }

  /** Badge diameter in px: 40 for 2–9 breeders, 48 for 10–99, 56 for 100 and more. */
  static clusterSize(count: number): number {
    return count < 10 ? 40 : count < 100 ? 48 : 56;
  }

  /** Contact goes on every breeder's popup but the signed-in user's own. */
  showContactFor(breederUserId: string): boolean {
    return this.showContact && breederUserId !== this.ownUserId;
  }

  /** Escape user-provided text before it goes into popup HTML */
  private escapeHtml(text: string): string {
    return String(text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Build HTML string for rating display inside a Leaflet popup.
   * Shows filled/half/empty stars with review count, or a "New" badge when there are no reviews.
   */
  private buildPopupRatingHtml(rating: number | null, reviewCount: number): string {
    if (!reviewCount || reviewCount === 0) {
      return '<div class="popup-rating"><span class="popup-new-badge">New</span></div>';
    }

    const r = Math.max(0, Math.min(5, rating ?? 0));
    let starsHtml = '';
    for (let i = 1; i <= 5; i++) {
      if (r >= i) {
        starsHtml += '<i class="bi bi-star-fill popup-star--filled"></i>';
      } else if (r >= i - 0.5) {
        starsHtml += '<i class="bi bi-star-half popup-star--filled"></i>';
      } else {
        starsHtml += '<i class="bi bi-star popup-star--empty"></i>';
      }
    }

    const countText = reviewCount === 1 ? '(1 review)' : `(${reviewCount} reviews)`;
    return `<div class="popup-rating"><span class="popup-stars">${starsHtml}</span> <span class="popup-count">${countText}</span></div>`;
  }

  ngOnInit(): void {
    // Component initialization
  }

  ngAfterViewInit(): void {
    this.initializeMap();
  }

  ngOnDestroy(): void {
    if (this.map) {
      this.map.remove();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (this.isInitialized) {
      if (changes['markers'] || changes['showContact'] || changes['ownUserId']) {
        this.updateMarkers();
      }
      if (changes['radius'] || changes['center']) {
        this.updateRadiusCircle();
      }
      if (changes['markers'] || changes['center'] || changes['radius']) {
        this.fitToResults();
      }
    }
  }

  /** Closest zoom when the view is fitted to a single result (street level is too close). */
  static readonly MAX_FIT_ZOOM = 12;

  /**
   * Frame the search after it changes: the searched ZIP and every result, with padding,
   * so a lone breeder 20 miles out is on screen without zooming by hand. With no results
   * the whole search radius is shown.
   */
  fitToResults(): void {
    if (!this.map || !this.center) return;
    const center = L.latLng(this.center.latitude, this.center.longitude);
    const points = Array.from(this.markerMap.values()).map(m => m.getLatLng());
    const bounds = points.length
      ? L.latLngBounds([center, ...points])
      : (this.radiusCircle?.getBounds() ?? L.latLngBounds([center, center]));
    // Leaflet needs the container size; a hidden map (Offspring view) has none.
    const size = this.map.getSize();
    if (!size.x || !size.y) {
      this.map.setView(center, this.map.getZoom(), { animate: false });
      return;
    }
    this.map.fitBounds(bounds, { padding: [48, 48], maxZoom: MapComponent.MAX_FIT_ZOOM, animate: false });
  }

  private initializeMap(): void {
    // Guard against double initialization
    if (this.isInitialized || this.map) {
      return;
    }
    
    // Initialize Leaflet map with OpenStreetMap tiles
    this.map = L.map('map', {
      center: L.latLng(this.center.latitude, this.center.longitude),
      zoom: 12,
      minZoom: 3,
      maxZoom: 18,
      zoomControl: true
    });

    // Add OpenStreetMap tile layer
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '© OpenStreetMap contributors'
    }).addTo(this.map);

    // Initialize marker cluster group with 80px radius
    this.markerClusterGroup = L.markerClusterGroup({
      maxClusterRadius: 80,
      spiderfyOnMaxZoom: true,
      showCoverageOnHover: false,
      zoomToBoundsOnClick: true,
      iconCreateFunction: cluster => MapComponent.clusterIcon(cluster.getChildCount())
    });

    this.map.addLayer(this.markerClusterGroup);

    // A spiderfied cluster's markers fan out around its spot: hide the badge there instead
    // of markercluster's faded copy, so nothing sits under the legs. Unspiderfy shows it again.
    this.markerClusterGroup.on('spiderfied', (e: L.MarkerClusterSpiderfyEvent) => e.cluster.setOpacity(0));

    // Markers and clusters are keyboard buttons (Leaflet gives them role="button"): give
    // each one a name when it is drawn, since clusters are created and dropped on zoom.
    this.map.on('layeradd', (e: L.LayerEvent) => this.labelLayer(e.layer));

    // Draw initial radius circle
    this.drawRadiusCircle(this.center, this.radius);

    this.isInitialized = true;

    // Force Leaflet to recalculate size after the layout has settled
    // Fixes gray tiles when the container size isn't final at init time
    setTimeout(() => {
      this.map.invalidateSize();
      if (this.markers.length > 0) this.fitToResults();
    }, 200);

    // Update markers if they were set before initialization (restored search)
    if (this.markers.length > 0) {
      this.updateMarkers();
      this.fitToResults();
    }
  }

  private updateMarkers(): void {
    if (!this.map || !this.markerClusterGroup) {
      return;
    }

    // Clear existing markers
    this.markerClusterGroup.clearLayers();
    this.markerMap.clear();

    // Add new markers with offset positions for privacy
    this.markers.forEach(breederMarker => {
      // Offset position by ~0.5-1.5 miles randomly for privacy
      const offsetPosition = this.offsetPosition(
        breederMarker.position.latitude,
        breederMarker.position.longitude
      );

      const marker = L.marker(
        L.latLng(offsetPosition.latitude, offsetPosition.longitude),
        { icon: this.createAnimalKindIcon(breederMarker), keyboard: true }
      );
      (marker as any)._a11yLabel = MapComponent.markerLabel(breederMarker);

      // Add click event
      marker.on('click', () => {
        this.markerClick.emit(breederMarker.id);
      });

      // Add hover events
      marker.on('mouseover', () => {
        this.markerHover.emit(breederMarker.id);
      });

      // Add popup with breeder info (approximate location notice)
      const b = breederMarker.breeder;
      marker.bindPopup(`
        <div class="breeder-popup">
          <h4>${this.escapeHtml(b.breeder_name)}</h4>
          ${this.buildPopupRatingHtml(b.rating, b.review_count)}
          <p>~${b.distance.toFixed(1)} miles away</p>
          <p class="approx-notice">📍 Approximate location</p>
          ${b.available_breeds.length > 0
            ? `<p>Breeds: ${b.available_breeds.map(br => this.escapeHtml(br.breed_name)).join(', ')}</p>`
            : ''}
          ${this.showContactFor(b.user_id)
            ? '<button type="button" class="popup-contact-btn"><i class="bi bi-chat-dots" aria-hidden="true"></i> Contact</button>'
            : ''}
        </div>
      `);

      // Wire the popup's Contact button each time the popup opens
      marker.on('popupopen', (e: L.PopupEvent) => {
        const popupEl = e.popup.getElement();
        const btn = popupEl?.querySelector<HTMLButtonElement>('.popup-contact-btn');
        if (btn) {
          btn.setAttribute('aria-label', `Contact ${b.breeder_name}`);
          btn.onclick = (ev) => {
            ev.stopPropagation();
            this.ngZone.run(() => this.contactClick.emit(breederMarker.id));
          };
        }
        this.wirePopupKeyboard(marker, popupEl);
      });

      this.markerClusterGroup.addLayer(marker);
      this.markerMap.set(breederMarker.id, marker);
    });
  }

  private drawRadiusCircle(center: Coordinates, radiusMiles: number): void {
    // Remove existing circle
    if (this.radiusCircle) {
      this.map.removeLayer(this.radiusCircle);
    }

    // Convert miles to meters (1 mile = 1609.34 meters)
    const radiusMeters = radiusMiles * 1609.34;

    // Create new circle
    this.radiusCircle = L.circle(L.latLng(center.latitude, center.longitude), {
      radius: radiusMeters,
      color: '#B4461E',
      fillColor: '#F2955B',
      fillOpacity: 0.1,
      weight: 2
    });

    this.radiusCircle.addTo(this.map);
  }

  private updateRadiusCircle(): void {
    if (this.map && this.center) {
      this.drawRadiusCircle(this.center, this.radius);
    }
  }

  /**
   * Offset a position by a random amount (~0.5-1.5 miles) for privacy.
   * Uses a seeded random based on lat/lng so the offset is consistent per location.
   */
  private offsetPosition(lat: number, lng: number): { latitude: number; longitude: number } {
    // Simple hash from coordinates for consistent offset per breeder
    const seed = Math.abs(Math.sin(lat * 12345.6789 + lng * 98765.4321)) * 10000;
    const angle = (seed % 360) * (Math.PI / 180);
    // Random offset between 0.005 and 0.015 degrees (~0.3-1 mile)
    const distance = 0.005 + (seed % 100) / 10000;
    return {
      latitude: lat + distance * Math.cos(angle),
      longitude: lng + distance * Math.sin(angle)
    };
  }

  /** Accessible name of a breeder marker: name, breeds and approximate distance. */
  static markerLabel(m: BreederMarker): string {
    const b = m.breeder;
    const breeds = b.available_breeds.map(br => br.breed_name).filter(Boolean).join(', ');
    const distance = Number.isFinite(b.distance) ? `about ${Math.round(b.distance)} mi away` : '';
    return [b.breeder_name || 'Breeder', breeds, distance].filter(Boolean).join(', ');
  }

  /** Name markers (from their breeder) and clusters (from their size) as they are drawn. */
  private labelLayer(layer: L.Layer): void {
    const el = (layer as L.Marker).getElement?.();
    if (!el) return;
    const label = (layer as any)._a11yLabel
      ?? ((layer as any).getChildCount
        ? `${(layer as any).getChildCount()} breeders here, zoom in`
        : null);
    if (label) el.setAttribute('aria-label', label);
  }

  /**
   * Keyboard use of an opened popup: focus moves into it (heading, then Contact), and
   * Escape closes it and returns focus to its marker.
   */
  private wirePopupKeyboard(marker: L.Marker, popupEl: HTMLElement | undefined): void {
    if (!popupEl) return;
    const content = popupEl.querySelector<HTMLElement>('.breeder-popup');
    const markerEl = marker.getElement();
    if (content) {
      content.setAttribute('tabindex', '-1');
      content.setAttribute('role', 'group');
      content.setAttribute('aria-label', markerEl?.getAttribute('aria-label') ?? 'Breeder');
    }
    const close = popupEl.querySelector<HTMLElement>('.leaflet-popup-close-button');
    close?.setAttribute('aria-label', 'Close breeder details');
    popupEl.onkeydown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        marker.closePopup();
        markerEl?.focus();
      }
    };
    // Only when the popup was opened from the keyboard: a mouse user keeps focus where it was.
    if (markerEl && document.activeElement === markerEl) {
      requestAnimationFrame(() => content?.focus({ preventScroll: true }));
    }
  }

  /**
   * Zoom to a specific marker by breeder ID
   */
  public zoomToMarker(breederId: string): void {
    const marker = this.markerMap.get(breederId);
    if (marker && this.map) {
      this.map.setView(marker.getLatLng(), 15, {
        animate: true,
        duration: 0.5
      });
      marker.openPopup();
    }
  }

  /**
   * Trigger bounce animation on a marker
   */
  public bounceMarker(breederId: string): void {
    const marker = this.markerMap.get(breederId);
    if (marker) {
      // Add bounce animation class
      const icon = marker.getElement();
      if (icon) {
        icon.classList.add('marker-bounce');
        
        // Remove class after animation completes
        setTimeout(() => {
          icon.classList.remove('marker-bounce');
        }, 600);
      }
    }
  }
}
