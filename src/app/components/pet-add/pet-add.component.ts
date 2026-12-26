import {
  ChangeDetectorRef, Component, EventEmitter, OnDestroy, OnInit, Output, QueryList, ViewChild, ViewChildren,
} from '@angular/core';
import { Subscription } from 'rxjs';
import { ConfirmService } from 'src/app/services/confirm.service';
import { ToastService } from 'src/app/services/toast.service';
import { ModalService } from './../../services/modal.service';
import { DataService } from './../../services/data.service';
import { FormControl, FormGroup, NgForm, Validators } from '@angular/forms';
import { IBreed } from 'src/app/models/breed';
import { ILocation } from 'src/app/models/location';
import { IPetType, PET_TYPES } from 'src/app/models/pet-type';
import { DatePipe } from '@angular/common';
import { ComboboxNav } from 'src/app/utils/combobox-nav';
import { IPet } from 'src/app/models/pet';
import { PetDocument } from 'src/app/models/pet-document';
import { PhotoCaptureKind } from 'src/app/models/photo-capture';
import { MAX_PET_DOCUMENTS } from 'src/app/utils/pet-documents';
import { idsOf, MAX_PET_PHOTOS, mergeStoredPhotos, StoredPetPhoto } from 'src/app/utils/pet-photos';
import { PetDocumentPickerComponent } from '../pet-document-picker/pet-document-picker.component';
import { PhonePhotoButtonComponent } from '../phone-photo-button/phone-photo-button.component';

@Component({
  standalone: false,
  selector: 'app-pet-add',
  templateUrl: './pet-add.component.html',
  styleUrls: ['./pet-add.component.css']
})
export class PetAddComponent implements OnInit, OnDestroy {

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
  readonly MAX_PHOTOS = MAX_PET_PHOTOS;
  /** Documents to upload after the photos. */
  documentFiles: File[] = [];
  readonly MAX_DOCUMENTS = MAX_PET_DOCUMENTS;

  // ── Saved early, for "Upload from phone" ─────────────────────────────────────
  /** Set once the pet exists on the server; the dialog may stay open to add more. */
  savedPet: { id: string; name: string } | null = null;
  /** What the phone (or this form) already stored on the saved pet. */
  storedPhotos: StoredPetPhoto[] = [];
  storedDocuments: PetDocument[] = [];
  /** A delete or reorder of stored photos is in flight. */
  photosBusy = false;
  /** The dialog is open (the phone buttons wait for uploads only then). */
  modalOpen = false;
  /** Phone button clicked while required fields were missing. */
  private phoneBlocked: PhotoCaptureKind | null = null;
  /** The form as last sent, to tell whether it was edited since. */
  private savedForm = '';
  private modalSub?: Subscription;
  private photoSync?: Subscription;
  private documentSync?: Subscription;

  @ViewChild(PetDocumentPickerComponent) documentPicker?: PetDocumentPickerComponent;
  @ViewChildren(PhonePhotoButtonComponent) phoneButtons: QueryList<PhonePhotoButtonComponent>;
  @ViewChild('addPet') public addPetForm: NgForm;

  /** Emitted when a pet is created, and again when the dialog is done with it, so the host can refresh. */
  @Output() petAdded = new EventEmitter<void>();

  /** True while the create request and photo uploads are in flight; blocks repeat submits. */
  isSaving = false;

  /** Picked documents are being converted; saving now would miss them. */
  preparingDocuments = false;

  constructor(
    private DataService: DataService,
    private modalService: ModalService,
    private toastService: ToastService,
    private confirmService: ConfirmService,
    private cdr: ChangeDetectorRef
  ) {
    this.maxDate = new Date();
  }

  // ── Lifecycle ───────────────────────────────────────────────────────────────

  ngOnInit(): void {
    this.modalSub = this.modalService.getModalState('addPetModal').subscribe(open => {
      this.modalOpen = open;
      // Closed with X, Escape or the backdrop after an early save: the next Add Pet starts empty
      if (!open && this.savedPet && !this.isSaving) this.resetForm();
    });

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

  ngOnDestroy(): void {
    this.modalSub?.unsubscribe();
    this.modalOpen = false;  // a save still running must not open a code or wait for the phone
    this.photoSync?.unsubscribe();
    this.documentSync?.unsubscribe();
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
    /** Kilograms, whatever unit the field shows */
    weight: new FormControl<number | null>(null, [Validators.required]),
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
    if (this.isSaving || this.preparingDocuments) return;
    this.save(() => this.resetForm());
  }

  /**
   * "Upload from phone" on a pet that isn't saved yet. The phone needs a pet to upload
   * to, so the form is saved first and stays open; then the QR code comes up.
   */
  saveForPhone(kind: PhotoCaptureKind): void {
    if (this.isSaving || this.preparingDocuments) return;
    if (this.missingFields.length > 0) {
      this.phoneBlocked = kind;
      this.form.markAllAsTouched();
      return;
    }
    this.phoneBlocked = null;
    this.save(() => {
      if (!this.stayOpen()) return;  // nobody is waiting for a code
      this.cdr.detectChanges();  // the button gets the new pet's id
      this.phoneButton(kind)?.open();
    });
  }

  private phoneButton(kind: PhotoCaptureKind): PhonePhotoButtonComponent | undefined {
    return this.phoneButtons?.find(button => button.kind === kind);
  }

  /** Why the phone button can't work yet; updates as the fields are filled in. */
  phoneProblem(kind: PhotoCaptureKind): string {
    const missing = this.phoneBlocked === kind ? this.missingFields : [];
    return missing.length ? `Fill in first: ${missing.join(', ')}` : '';
  }

  private get missingFields(): string[] {
    const labels: Record<string, string> = {
      gender: 'gender', name: 'pet name', breed_name: 'breed', pet_dob: 'date of birth', weight: 'weight',
      location_name: 'location', pet_desc: 'a shorter description',
    };
    return Object.keys(labels).filter(key => this.form.get(key)!.invalid).map(key => labels[key]);
  }

  /** Creates the pet (or updates it, if it was saved for the phone), then uploads the picked files. */
  private save(done: () => void): void {
    this.startSaving();
    if (this.savedPet) {
      this.updateSavedPet(this.savedPet.id, () => this.uploadPending(done));
      return;
    }

    const formAsSent = JSON.stringify(this.form.value);
    const dateSendingToServer = new DatePipe('en-US')
      .transform(this.form.value.pet_dob, 'yyyy-MM-dd');

    this.DataService.createPet({
      name:                 this.form.value.name              as string,
      breed_name:           this.form.value.breed_name        as string,
      description:          this.form.value.pet_desc          as string,
      pet_dob:              dateSendingToServer               as string,
      gender:               this.form.value.gender            as string,
      weight:               this.form.value.weight            ?? null,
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
        this.savedPet = { id: createdPet.id, name: createdPet.name };
        this.savedForm = formAsSent;
        this.petAdded.emit();
        this.uploadPending(done);
      },
      error: (error) => {
        this.isSaving = false;
        console.error('Error creating pet:', error);
        this.toastService.error(error.message || 'Failed to create pet. Please try again.', 'Could not add pet');
      }
    });
  }

  /** Sends edits made after the pet was saved for the phone, if there are any. */
  private updateSavedPet(petId: string, next: () => void): void {
    const form = this.form.value;
    const formAsSent = JSON.stringify(form);
    if (formAsSent === this.savedForm) {
      next();
      return;
    }
    this.DataService.updatePet(petId, {
      name: form.name,
      breed_id: this.breeds.find(b => b.name === form.breed_name)?.id ?? null,
      location_id: this.locations.find(l => l.name === form.location_name)?.id ?? null,
      date_of_birth: new DatePipe('en-US').transform(form.pet_dob, 'yyyy-MM-dd'),
      gender: form.gender,
      weight: form.weight,
      description: form.pet_desc || null,
      has_microchip: !!form.has_microchip,
      has_vaccination: !!form.has_vaccination,
      has_healthcertificate: !!form.has_healthcertificate,
      has_dewormed: !!form.has_dewormed,
      has_birthcertificate: !!form.has_birthcertificate,
    }).subscribe({
      next: updated => {
        this.savedForm = formAsSent;
        if (this.savedPet) this.savedPet = { ...this.savedPet, name: updated.name };
        next();
      },
      error: error => {
        this.isSaving = false;
        this.toastService.error(error.message || 'Please try again.', 'Could not save the changes');
        if (!this.modalOpen) this.resetForm();
      },
    });
  }

  /**
   * Uploads the picked photos, then the documents, one at a time (the first photo becomes
   * the main one). Photos added meanwhile are taken too; files that fail stay in the form.
   */
  private uploadPending(done: () => void): void {
    const petId = this.savedPet!.id;
    const tried = new Set<File>();

    const next = (): void => {
      const photo = this.imageFiles.find(f => !tried.has(f));
      const file = photo ?? this.documentFiles.find(f => !tried.has(f));
      if (!file) {
        done();
        return;
      }
      tried.add(file);
      if (photo) {
        this.DataService.uploadPetImage(petId, photo).subscribe({
          next: pet => {
            this.imageFiles = this.imageFiles.filter(f => f !== photo);
            // The answer lists every photo; the newest one is this upload
            this.phoneButton('pet')?.exclude(Math.max(...(pet.images ?? []).map(img => img.id)));
            this.mergePhotos(pet);
            next();
          },
          error: next,
        });
      } else {
        this.DataService.uploadPetDocument(petId, file).subscribe({
          next: (doc: PetDocument) => {
            this.documentFiles = this.documentFiles.filter(f => f !== file);
            this.phoneButton('pet-document')?.exclude(doc.id);
            this.storedDocuments = [...this.storedDocuments, doc];
            next();
          },
          error: next,
        });
      }
    };

    next();
  }

  onPhotosPicked(files: File[]): void {
    this.imageFiles = files;
    this.uploadPickedNow();
  }

  onDocumentsPicked(files: File[]): void {
    this.documentFiles = files;
    this.uploadPickedNow();
  }

  /**
   * Once the pet is saved, picked files go up right away: closing the dialog can't lose
   * them, and the phone sees them in its count.
   */
  private uploadPickedNow(): void {
    if (!this.savedPet || this.isSaving) return;
    this.startSaving();
    this.uploadPending(() => this.stayOpen());
  }

  private startSaving(): void {
    this.isSaving = true;
    // A refresh that started before the uploads would drop them from the lists
    this.photoSync?.unsubscribe();
    this.documentSync?.unsubscribe();
  }

  /** The pet is saved and the dialog stays open for more; false if it was closed meanwhile. */
  private stayOpen(): boolean {
    if (!this.modalOpen) {
      this.resetForm();
      return false;
    }
    this.isSaving = false;
    this.warnAboutLeftFiles('They are still in the form: click Done to try again.');
    return true;
  }

  /** Files still in the form after an upload are the ones that failed. */
  private warnAboutLeftFiles(advice: string): void {
    const left = [
      this.imageFiles.length ? `${this.imageFiles.length} photo(s)` : '',
      this.documentFiles.length ? `${this.documentFiles.length} document(s)` : '',
    ].filter(Boolean).join(' and ');
    if (left) this.toastService.warning(`${left} could not be uploaded. ${advice}`, 'Some files failed');
  }

  // ── Photos and documents already on the saved pet ────────────────────────────

  get storedPhotoIds(): number[] {
    return this.photoIds(this.storedPhotos);
  }

  get storedDocumentIds(): number[] {
    return this.documentIds(this.storedDocuments);
  }

  private readonly photoIds = idsOf<StoredPetPhoto>();
  private readonly documentIds = idsOf<PetDocument>();

  /** Picks up photos the phone uploaded. */
  syncPhotos(): void {
    if (!this.savedPet || this.photosBusy || this.isSaving || (this.photoSync && !this.photoSync.closed)) return;
    this.photoSync = this.DataService.getPet(this.savedPet.id).subscribe({
      next: pet => this.mergePhotos(pet),
      error: () => { /* transient; the next tick tries again */ },
    });
  }

  /** Picks up documents the phone uploaded. Known ones keep their link, so previews don't reload. */
  syncDocuments(): void {
    if (!this.savedPet || this.isSaving || (this.documentSync && !this.documentSync.closed)) return;
    this.documentSync = this.DataService.getPetDocuments(this.savedPet.id).subscribe({
      next: (docs: PetDocument[]) => {
        const known = new Map(this.storedDocuments.map(d => [d.id, d]));
        if (docs.length === known.size && docs.every(d => known.has(d.id))) return;
        this.storedDocuments = docs.map(d => known.get(d.id) ?? d);
        this.cdr.markForCheck();
      },
      error: () => { /* transient; the next tick tries again */ },
    });
  }

  private mergePhotos(pet: IPet): void {
    const merged = mergeStoredPhotos(this.storedPhotos, pet);
    if (!merged) return;
    this.storedPhotos = merged;
    this.cdr.markForCheck();
  }

  async removeStoredPhoto(photo: StoredPetPhoto): Promise<void> {
    if (!(await this.confirmService.confirm({ title: 'Delete photo?', message: 'This photo will be permanently removed.', confirmText: 'Delete', danger: true }))) return;
    if (!this.savedPet || photo.id === null) return;
    const petId = this.savedPet.id;
    this.startPhotoChange();
    this.DataService.deletePetImage(petId, photo.id).subscribe({
      next: pet => {
        if (this.savedPet?.id !== petId) return;  // the dialog has moved on
        this.photosBusy = false;
        this.mergePhotos(pet);
      },
      error: () => {
        if (this.savedPet?.id === petId) this.photosBusy = false;
        this.toastService.error('Failed to delete photo. Please try again.');
      },
    });
  }

  /** New order from the uploader (drag, Shift+arrows, make main). The server makes the first photo the main one. */
  reorderStoredPhotos(next: StoredPetPhoto[]): void {
    if (!this.savedPet || this.photosBusy) return;
    const petId = this.savedPet.id;
    const previous = this.storedPhotos;
    this.storedPhotos = next.map((photo, i) => ({ ...photo, is_primary: i === 0 }));
    this.startPhotoChange();
    this.DataService.reorderPetImages(petId, next.map(photo => photo.id!)).subscribe({
      next: () => {
        if (this.savedPet?.id === petId) this.photosBusy = false;
      },
      error: () => {
        if (this.savedPet?.id !== petId) return;  // the dialog has moved on
        this.photosBusy = false;
        // Photos uploaded while the request ran stay, after the old order
        const before = new Set(previous.map(photo => photo.id));
        this.storedPhotos = [...previous, ...this.storedPhotos.filter(photo => !before.has(photo.id))];
        this.toastService.error('Failed to reorder photos. Please try again.');
        this.syncPhotos();  // a photo from the phone may have landed since the last refresh
      },
    });
  }

  /** A refresh that started before a change here could bring back a deleted photo or an old order. */
  private startPhotoChange(): void {
    this.photosBusy = true;
    this.photoSync?.unsubscribe();
  }

  async removeStoredDocument(doc: PetDocument): Promise<void> {
    if (!(await this.confirmService.confirm({ title: 'Delete document?', message: `"${doc.file_name}" will be permanently removed.`, confirmText: 'Delete', danger: true }))) return;
    if (!this.savedPet) return;
    this.DataService.deletePetDocument(this.savedPet.id, doc.id).subscribe({
      next: () => {
        this.documentSync?.unsubscribe();
        this.storedDocuments = this.storedDocuments.filter(d => d.id !== doc.id);
      },
      error: () => this.toastService.error('Failed to delete document. Please try again.'),
    });
  }

  // ── Reset ────────────────────────────────────────────────────────────────────

  /** Closes the dialog and empties the form; confirms the pet if one was saved. */
  resetForm(): void {
    const saved = this.savedPet;
    this.savedPet = null;
    this.savedForm = '';
    this.isSaving = false;
    this.phoneBlocked = null;
    this.photoSync?.unsubscribe();
    this.documentSync?.unsubscribe();
    this.photosBusy = false;
    this.storedPhotos = [];
    this.storedDocuments = [];

    // reset() keeps validators, so required fields stay invalid until filled again
    this.addPetForm.resetForm();
    this.form.reset();
    this.breedStatus = null;

    if (saved) this.warnAboutLeftFiles('You can add them from the pet\'s card.');
    this.documentPicker?.cancel();
    // The pickers revoke their preview URLs when the lists empty
    this.imageFiles = [];
    this.documentFiles = [];
    this.selectedPetType = '';
    this.applyDefaultLocation();

    this.modalService.close('addPetModal');

    if (saved) {
      this.toastService.success(`${saved.name} was added to your pets`, 'Pet added');
      this.petAdded.emit();
    }
  }

  modalClose(): void {
    this.modalService.close('addPetModal');
  }
}
