import { Component, OnInit, ChangeDetectorRef, ViewChild, HostListener } from '@angular/core';
import { Router, NavigationEnd, ActivatedRoute } from '@angular/router';
import { ConfirmService } from 'src/app/services/confirm.service';
import { filter } from 'rxjs/operators';
import { IPet } from 'src/app/models/pet';
import { ILocation } from 'src/app/models/location';
import { IBreed } from 'src/app/models/breed';
import { DataService } from 'src/app/services/data.service';
import { ModalService } from 'src/app/services/modal.service';
import { AuthService } from 'src/app/services/auth.service';
import { FilterConfig, FilterValues } from '../shared/filter-widget/filter-widget.component';
import { PageHeaderConfig } from '../page-header/page-header.component';
import { environment } from 'src/environments/environment';
import { ImportWizardComponent, IMPORT_WIZARD_MODAL_ID } from '../import-wizard/import-wizard.component';
import { formatDisplayDate } from 'src/app/utils/format-utils';
import { formatPetWeight } from 'src/app/utils/pet-weight';
import { WeightUnitService } from 'src/app/services/weight-unit.service';
import { calculatePetAge } from 'src/app/utils/pet-utils';
import { HeatHistoryComponent } from '../heat-history/heat-history.component';

export const HEAT_HISTORY_MODAL_ID = 'petHeatHistoryModal';

@Component({
  standalone: false,
  selector: 'app-pets',
  templateUrl: './pets.component.html',
  styleUrls: ['./pets.component.css']
})
export class PetsComponent implements OnInit {
  /** Filter panel visibility on laptop widths (see shared filter widget). */
  filtersOpen = false;
  
  headerConfig: PageHeaderConfig = {
    title: 'Pets Management',
    icon: 'bi bi-card-list',
    showLayoutSwitcher: true,
    showSearch: true,
    searchPlaceholder: 'Search pets…',
    showActionButton: false
  };

  /** Speed-dial is no longer used — buttons are inline in header */
  isDropdownOpen = false;

  @ViewChild(ImportWizardComponent) importWizard!: ImportWizardComponent;

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('.split-btn-group')) {
      this.isDropdownOpen = false;
    }
  }

  constructor(
    public DataService: DataService,
    public ModalService: ModalService,
    private cdr: ChangeDetectorRef,
    private router: Router,
    private authService: AuthService,
    private route: ActivatedRoute,
    private confirmService: ConfirmService,
    private weightUnit: WeightUnitService
  ){}

  /** `/pets?new=1` (from Add Offspring): open Add Pet once locations are known. */
  private openAddPetWhenReady = false;

  pets: IPet [] = [];
  filteredPets: IPet[] = [];
  locations: ILocation[] = [];
  breeds: IBreed[] = [];
  pet: IPet;
  view: string = localStorage.getItem('pets_view') || 'cards';
  title: string = 'Pets';
  term: string = '';
  petId: string = '';
  selectedPetForBreeding: IPet | null = null;
  selectedPetForDocuments: IPet | null = null;
  selectedPetForHeat: IPet | null = null;
  /** Standalone heat history, rendered with ngComponentOutlet inside its modal. */
  readonly heatHistoryComponent = HeatHistoryComponent;
  readonly heatHistoryModalId = HEAT_HISTORY_MODAL_ID;
  heatHistoryInputs: Record<string, unknown> = {};
  isLoading: boolean = true;
  locationsLoaded: boolean = false;
  apiHost = environment.API_HOST;
  
  // Filter widget configuration
  filterConfig: FilterConfig = {
    showLocation: true,
    showGender: true,
    showPetType: true,
    showStatus: false,
    showBreed: false,
    showHealthRecords: true
  };
  
  // Current filter values
  currentFilters: FilterValues = {};

  // Mobile filter drawer
  isMobileFilterOpen = false;
  mobileFilters: { location: string; gender: string; petType: string } = {
    location: '', gender: '', petType: ''
  };

  ngOnInit(): void {
    if (this.route.snapshot.queryParamMap.get('new') === '1') {
      this.openAddPetWhenReady = true;
      this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    }
    this.loadPets();
    this.loadLocations();
    this.loadBreeds();
    
    // Reload pets when navigating back to this component
    // This ensures newly added puppies from litter flow are displayed
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe(() => {
      // Only reload if we're on the pets route
      if (this.router.url.includes('/pets')) {
        this.loadPets();
      }
    });
  }

  loadPets(): void {
    const userId = this.authService.currentUser?.id;
    if (!userId) {
      console.error('No user ID available');
      this.isLoading = false;
      return;
    }
    
    this.isLoading = true;
    this.DataService.getPetsByBreeder(userId).subscribe({
      next: (pets) => {
        console.log('All pets loaded:', pets);
        console.log('Pets with is_puppy values:', pets.map(p => ({ name: p.name, is_puppy: p.is_puppy, type: typeof p.is_puppy })));
        this.pets = pets;
        this.applyFilters();
        this.isLoading = false;
        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('Error loading pets:', error);
        this.isLoading = false;
        this.cdr.detectChanges();
      }
    });
  }

  loadLocations(): void {
    this.DataService.getLocations().subscribe((locations) => {
      this.locations = locations;
      this.locationsLoaded = true;
      if (this.openAddPetWhenReady) {
        this.openAddPetWhenReady = false;
        setTimeout(() => this.isImportCsvDisabled ? this.suggestLocationFirst() : this.onAddPetClick());
      }
    });
  }

  loadBreeds(): void {
    this.DataService.getBreeds().subscribe((breeds) => {
      this.breeds = breeds;
    });
  }

  onFilterChange(filters: FilterValues): void {
    this.currentFilters = filters;
    this.applyFilters();
  }

  onClearFilters(): void {
    this.currentFilters = {};
    this.applyFilters();
  }

  applyFilters(): void {
    this.filteredPets = this.pets.filter(pet => {
      // Always exclude puppies from the pets screen
      if (pet.is_puppy) {
        return false;
      }

      // Location filter
      if (this.currentFilters.location && pet.location_name !== this.currentFilters.location) {
        return false;
      }

      // Gender filter
      if (this.currentFilters.gender && pet.gender !== this.currentFilters.gender) {
        return false;
      }

      // Pet type filter - match pet's breed_id with breeds array and check kind
      if (this.currentFilters.petType) {
        const breed = this.breeds.find(b => b.id === pet.breed_id);
        if (!breed || breed.kind !== this.currentFilters.petType) {
          return false;
        }
      }

      // Health filters - pet must have ALL selected health records
      if (this.currentFilters.healthFilters) {
        if (this.currentFilters.healthFilters.vaccination && !pet.has_vaccination) {
          return false;
        }
        if (this.currentFilters.healthFilters.microchip && !pet.has_microchip) {
          return false;
        }
        if (this.currentFilters.healthFilters.healthcertificate && !pet.has_healthcertificate) {
          return false;
        }
        if (this.currentFilters.healthFilters.dewormed && !pet.has_dewormed) {
          return false;
        }
        if (this.currentFilters.healthFilters.birthcertificate && !pet.has_birthcertificate) {
          return false;
        }
      }

      return true;
    });
  }

  hasActiveFilters(): boolean {
    return (this.currentFilters && Object.keys(this.currentFilters).length > 0) ||
           !!(this.mobileFilters.location || this.mobileFilters.gender || this.mobileFilters.petType);
  }

  applyMobileFilters(): void {
    this.currentFilters = {
      ...(this.mobileFilters.location ? { location: this.mobileFilters.location } : {}),
      ...(this.mobileFilters.gender   ? { gender:   this.mobileFilters.gender }   : {}),
      ...(this.mobileFilters.petType  ? { petType:  this.mobileFilters.petType }  : {}),
    };
    this.applyFilters();
  }

  clearMobileFilters(): void {
    this.mobileFilters = { location: '', gender: '', petType: '' };
    this.currentFilters = {};
    this.applyFilters();
    this.isMobileFilterOpen = false;
  }

  changeLayout(viewType: string) {
    this.view = viewType;
    console.log('Layout changed to: ' + viewType);
  }
  
  onLayoutChange(layout: 'table' | 'cards') {
    this.view = layout;
    localStorage.setItem('pets_view', layout);
  }
  
  onSearchTermChange(term: string) {
    this.term = term;
  }
  
  onAddPetClick() {
    if (this.isImportCsvDisabled) return;
    this.openAddPetModal();
  }

  /** No breeding location yet, so pets can't be added. */
  get needsLocation(): boolean {
    return this.locationsLoaded && (!this.locations || this.locations.length === 0);
  }

  get isImportCsvDisabled(): boolean {
    return !this.locations || this.locations.length === 0;
  }

  get importCsvTooltip(): string {
    return this.isImportCsvDisabled
      ? 'You need to create at least one location in Settings before importing pets'
      : 'Import CSV';
  }

  openImportWizard(): void {
    if (this.isImportCsvDisabled) return;

    // Set wizard inputs before opening
    if (this.importWizard) {
      this.importWizard.breeds = this.breeds;
      this.importWizard.locations = this.locations;
      this.importWizard.currentPetCount = this.pets.length;
    }

    this.ModalService.open(IMPORT_WIZARD_MODAL_ID);
  }

  searchPets(event: any){
    this.term = event.target.value;
    console.log('searching... ' + this.term);
  }

  /** Pets are kept at a breeding location, so one is needed before Add Pet. */
  async suggestLocationFirst(): Promise<void> {
    const go = await this.confirmService.confirm({
      title: 'Add a breeding location first',
      message: 'Your pets are kept at a breeding location, and you don\'t have one yet. Add it in Settings, then come back to add your pets.',
      confirmText: 'Add location',
      cancelText: 'Not now',
    });
    if (go) this.router.navigate(['/settings/locations'], { queryParams: { new: 1 } });
  }

  openAddPetModal(): void {
    this.ModalService.open('addPetModal');
  }

  deletePet(emittedPetId: any){
    this.petId = emittedPetId;
    this.ModalService.open('deletePetModal');
    console.log('deleting pet id: ' + emittedPetId);
  }

  editPet(emittedPet: any){
    this.pet = emittedPet;
    this.ModalService.open('editPetModal');
  }

  openQuickBreeding(emittedPet: IPet): void {
    this.selectedPetForBreeding = emittedPet;
    this.ModalService.open('quickBreedingModal');
    console.log('Opening quick breeding for pet:', emittedPet.name);
  }
  openPetDocuments(emittedPet: IPet): void {
    this.selectedPetForDocuments = emittedPet;
    this.ModalService.open('petDocumentsModal');
  }

  /** Heat history is for female dogs only. */
  isFemale(pet: IPet | null | undefined): boolean {
    return (pet?.gender || '').toLowerCase() === 'female';
  }

  openHeatHistory(emittedPet: IPet): void {
    if (!this.isFemale(emittedPet)) return;
    this.selectedPetForHeat = emittedPet;
    this.heatHistoryInputs = {
      petId: String(emittedPet.id),
      petName: emittedPet.name,
      modalId: HEAT_HISTORY_MODAL_ID,
    };
    this.ModalService.open(HEAT_HISTORY_MODAL_ID);
  }

  onPetUpdated(): void {
    // Reload pets list after update
    this.loadPets();
  }

  getBreedName(pet: IPet): string {
    return this.breeds.find(b => b.id === pet.breed_id)?.name ?? '';
  }

  formatDate(value: string): string {
    return formatDisplayDate(value);
  }

  formatWeight(kg: number): string {
    return formatPetWeight(kg, this.weightUnit.petUnit());
  }

  getAge(dateOfBirth: string): string {
    return calculatePetAge(dateOfBirth);
  }

  getPetImageUrl(pet: IPet): string {
    if (pet.image_url) return `${this.apiHost}${pet.image_url}`;
    if (pet.image_path) return `${this.apiHost}/storage/${pet.image_path}`;
    return '';
  }

}
