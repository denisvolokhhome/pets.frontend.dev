import { Component, OnInit, ViewChild, Output, EventEmitter } from '@angular/core';
import { ToastService } from 'src/app/services/toast.service';
import { ModalService } from './../../services/modal.service';
import { DataService } from './../../services/data.service';
import { FormControl, FormGroup, NgForm, Validators } from '@angular/forms';
import { IBreed } from 'src/app/models/breed';
import { ILocation } from 'src/app/models/location';
import { IPetType, PET_TYPES } from 'src/app/models/pet-type';
import { DatePipe } from '@angular/common';
import { ComboboxNav } from 'src/app/utils/combobox-nav';

@Component({
  standalone: false,
  selector: 'app-pet-add',
  templateUrl: './pet-add.component.html',
  styleUrls: ['./pet-add.component.css']
})
export class PetAddComponent implements OnInit {

  // ── Pet type tiles ──────────────────────────────────────────────────────────
  petTypes: IPetType[] = PET_TYPES;
  selectedPetType: string = '';

  // ── Breeds ──────────────────────────────────────────────────────────────────
  breeds: IBreed[] = [];
  filteredBreeds: IBreed[] = [];
  showBreedDropdown: boolean = false;
  /** Keyboard highlight in the breed list (APG combobox) */
  readonly breedNav = new ComboboxNav('pet-add-breed-option');

  /** "Golden Retriever selected" under the field after a pick from the list */
  breedStatus: string | null = null;
  private breedBlurTimer?: ReturnType<typeof setTimeout>;

  get breedListOpen(): boolean {
    return this.showBreedDropdown && this.filteredBreeds.length > 0;
  }

  // ── Locations ───────────────────────────────────────────────────────────────
  locations: ILocation[] = [];

  // ── Date cap ────────────────────────────────────────────────────────────────
  maxDate: Date;

  // ── Multi-image upload ──────────────────────────────────────────────────────
  /** Photos to upload, in order; the first one is the main photo. Previews live in <app-photo-uploader>. */
  imageFiles: File[] = [];
  readonly MAX_PHOTOS = 5;

  @ViewChild('addPet') public addPetForm: NgForm;

  /** Emitted after a pet (and its photos) is saved so the host can refresh. */
  @Output() petAdded = new EventEmitter<void>();

  /** True while the create request and photo uploads are in flight; blocks repeat submits. */
  isSaving = false;

  private savedPetName = '';
  private failedImageUploads = 0;

  constructor(
    private DataService: DataService,
    private modalService: ModalService,
    private toastService: ToastService
  ) {
    this.maxDate = new Date();
  }

  // ── Lifecycle ───────────────────────────────────────────────────────────────

  ngOnInit(): void {
    // Load ALL breeds initially (no kind filter)
    this.DataService.getBreeds().subscribe(breeds => {
      this.breeds = breeds;
      this.filteredBreeds = breeds;
    });

    this.DataService.getLocations(localStorage.getItem('id')).subscribe(locations => {
      this.locations = locations;
      this.applyDefaultLocation();
    });
  }

  /** Preselect the default location, or the only location if there's just one. */
  private applyDefaultLocation(): void {
    const defaultLocation = this.locations.find(l => l.is_default)
      ?? (this.locations.length === 1 ? this.locations[0] : undefined);
    if (defaultLocation) {
      this.location_name.setValue(defaultLocation.name);
    }
  }

  // ── Pet type selection ──────────────────────────────────────────────────────

  selectPetType(kind: string): void {
    this.selectedPetType = kind;

    // Re-fetch breeds filtered by kind
    this.DataService.getBreeds(kind).subscribe(breeds => {
      this.breeds = breeds;
      this.filteredBreeds = breeds;
    });

    // Clear selected breed when type changes
    this.breed_name.setValue('');
    this.breedStatus = null;
  }

  // ── Breed autocomplete ──────────────────────────────────────────────────────

  filterBreeds(event: any): void {
    const searchTerm = event.target.value.toLowerCase();
    this.filteredBreeds = searchTerm
      ? this.breeds.filter(b => b.name.toLowerCase().includes(searchTerm))
      : this.breeds;
    this.showBreedDropdown = true;
    this.breedStatus = null;
    // Typing highlights the first match, so Enter picks it; an empty field highlights nothing
    this.breedNav.reset(this.filteredBreeds.length, !!searchTerm);
  }

  /** Arrows move the highlight, Enter picks it (instead of submitting the form), Escape closes. */
  onBreedKeydown(event: KeyboardEvent): void {
    const used = this.breedNav.handleKeydown(event, {
      items: this.filteredBreeds,
      open: this.breedListOpen,
      setOpen: open => (this.showBreedDropdown = open),
      select: breed => this.selectBreed(breed.name),
    });
    // An open list with nothing highlighted: Enter only closes it, it never saves the form
    if (!used && event.key === 'Enter' && this.breedListOpen) {
      event.preventDefault();
      this.showBreedDropdown = false;
    }
  }

  onBreedFocus(): void {
    clearTimeout(this.breedBlurTimer);
    this.showBreedDropdown = true;
  }

  selectBreed(breedName: string): void {
    this.breed_name.setValue(breedName);
    this.showBreedDropdown = false;
    this.breedNav.reset(0);
    this.breedStatus = `${breedName} selected`;
  }

  onBreedBlur(): void {
    this.breedBlurTimer = setTimeout(() => { this.showBreedDropdown = false; }, 200);
  }

  // ── Form ────────────────────────────────────────────────────────────────────

  form = new FormGroup({
    name: new FormControl<string>('', [Validators.required]),
    breed_name: new FormControl<string>('', [Validators.required]),
    pet_desc: new FormControl<string>('', [
      Validators.minLength(0),
      Validators.maxLength(200),
    ]),
    pet_dob: new FormControl('', [Validators.required]),
    gender: new FormControl('', [Validators.required]),
    weight: new FormControl('', [Validators.required]),
    location_name: new FormControl('', [Validators.required]),
    image: new FormControl(''),
    has_vaccination: new FormControl(''),
    has_microchip: new FormControl(''),
    has_healthcertificate: new FormControl(''),
    has_dewormed: new FormControl(''),
    has_birthcertificate: new FormControl('')
  });

  // ── Getters ─────────────────────────────────────────────────────────────────

  get name()          { return this.form.controls.name          as FormControl; }
  get breed_name()    { return this.form.controls.breed_name    as FormControl; }
  get description()   { return this.form.controls.pet_desc      as FormControl; }
  get pet_dob()       { return this.form.controls.pet_dob       as FormControl; }
  get gender()        { return this.form.controls.gender        as FormControl; }
  get weight()        { return this.form.controls.weight        as FormControl; }
  get location_name() { return this.form.controls.location_name as FormControl; }

  // ── Submit ───────────────────────────────────────────────────────────────────

  submit(): void {
    if (this.isSaving) return;
    this.isSaving = true;

    const dateSendingToServer = new DatePipe('en-US')
      .transform(this.form.value.pet_dob, 'yyyy-MM-dd');

    this.DataService.createPet({
      name:                 this.form.value.name              as string,
      breed_name:           this.form.value.breed_name        as string,
      description:          this.form.value.pet_desc          as string,
      pet_dob:              dateSendingToServer               as string,
      gender:               this.form.value.gender            as string,
      weight:               this.form.value.weight            as string,
      location_name:        this.form.value.location_name     as string,
      is_puppy:             0,
      has_microchip:        this.form.value.has_microchip        ? 1 : 0 as number,
      has_vaccination:      this.form.value.has_vaccination      ? 1 : 0 as number,
      has_healthcertificate:this.form.value.has_healthcertificate? 1 : 0 as number,
      has_dewormed:         this.form.value.has_dewormed         ? 1 : 0 as number,
      has_birthcertificate: this.form.value.has_birthcertificate ? 1 : 0 as number,
      id:                   localStorage.getItem('id')
    }).subscribe({
      next: (createdPet) => {
        this.savedPetName = createdPet.name;
        this.failedImageUploads = 0;
        if (this.imageFiles.length > 0) {
          // Upload images sequentially, then reset
          this.uploadImagesSequentially(createdPet.id, 0);
        } else {
          this.resetForm();
        }
      },
      error: (error) => {
        this.isSaving = false;
        console.error('Error creating pet:', error);
        this.toastService.error(error.message || 'Failed to create pet. Please try again.', 'Could not add pet');
      }
    });
  }

  private uploadImagesSequentially(petId: string, index: number): void {
    if (index >= this.imageFiles.length) {
      this.resetForm();
      return;
    }

    this.DataService.uploadPetImage(petId, this.imageFiles[index]).subscribe({
      next: () => this.uploadImagesSequentially(petId, index + 1),
      error: (error) => {
        console.error(`Error uploading image ${index + 1}:`, error);
        this.failedImageUploads++;
        // Continue uploading remaining images even if one fails
        this.uploadImagesSequentially(petId, index + 1);
      }
    });
  }

  // ── Reset ────────────────────────────────────────────────────────────────────

  resetForm(): void {
    this.isSaving = false;

    // reset() keeps validators, so required fields stay invalid until filled again
    this.addPetForm.resetForm();
    this.form.reset();
    this.breedStatus = null;

    // The photo uploader revokes its preview URLs when the list empties
    this.imageFiles = [];
    this.selectedPetType = '';
    this.applyDefaultLocation();

    this.modalService.close('addPetModal');

    if (this.savedPetName) {
      this.toastService.success(`${this.savedPetName} was added to your pets`, 'Pet added');
      if (this.failedImageUploads > 0) {
        this.toastService.warning(
          `${this.failedImageUploads} photo(s) could not be uploaded. You can add them from Edit.`,
          'Some photos failed'
        );
      }
      this.savedPetName = '';
      this.petAdded.emit();
    }
  }

  modalClose(): void {
    this.modalService.close('addPetModal');
  }
}