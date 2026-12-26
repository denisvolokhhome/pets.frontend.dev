import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { PetAddComponent } from './pet-add.component';

describe('PetAddComponent submit', () => {
  let dataService: jasmine.SpyObj<any>;
  let modalService: jasmine.SpyObj<any>;
  let toastService: jasmine.SpyObj<any>;
  let confirmService: jasmine.SpyObj<any>;
  let modalOpen: BehaviorSubject<boolean>;
  let component: PetAddComponent;

  beforeEach(() => {
    dataService = jasmine.createSpyObj('DataService', [
      'createPet', 'updatePet', 'getPet', 'uploadPetImage', 'uploadPetDocument', 'getPetDocuments', 'deletePetImage', 'reorderPetImages',
      'getBreeds', 'getLocations',
    ]);
    dataService.getBreeds.and.returnValue(of([{ id: 1, name: 'Beagle', kind: 'dog' }]));
    dataService.getLocations.and.returnValue(of([{ id: 4, name: 'Home', is_default: true }]));
    modalService = jasmine.createSpyObj('ModalService', ['close', 'getModalState']);
    modalOpen = new BehaviorSubject(true);
    modalService.getModalState.and.returnValue(modalOpen);
    modalService.close.and.callFake(() => modalOpen.next(false));
    confirmService = jasmine.createSpyObj('ConfirmService', ['confirm']);
    toastService = jasmine.createSpyObj('ToastService', ['success', 'error', 'warning']);
    component = new PetAddComponent(dataService, modalService, toastService, confirmService, { markForCheck() {}, detectChanges() {} } as any);
    component.addPetForm = jasmine.createSpyObj('NgForm', ['resetForm']);
  });

  it('sends only one create request when Save is clicked repeatedly', () => {
    const response = new Subject<any>();
    dataService.createPet.and.returnValue(response);

    component.submit();
    component.submit();
    component.submit();

    expect(dataService.createPet).toHaveBeenCalledTimes(1);
    expect(component.isSaving).toBeTrue();

    response.next({ id: 'p1', name: 'Rex' });
    response.complete();

    expect(component.isSaving).toBeFalse();
  });

  it('allows a retry after the create request fails', () => {
    dataService.createPet.and.returnValue(throwError(() => new Error('boom')));

    component.submit();
    expect(component.isSaving).toBeFalse();

    component.submit();
    expect(dataService.createPet).toHaveBeenCalledTimes(2);
  });

  it('breed field: typing highlights the first match, Enter picks it instead of submitting, Escape closes', () => {
    component.breeds = [
      { id: 7, name: 'Labrador Retriever' } as any,
      { id: 8, name: 'Golden Retriever' } as any,
    ];
    component.filterBreeds({ target: { value: 'retr' } });
    expect(component.breedNav.activeIndex).toBe(0);
    const key = (k: string) => {
      const e = new KeyboardEvent('keydown', { key: k, cancelable: true });
      component.onBreedKeydown(e);
      return e;
    };
    key('ArrowDown');
    const enter = key('Enter');
    expect(enter.defaultPrevented).toBeTrue(); // the form is not submitted
    expect(component.breed_name.value).toBe('Golden Retriever');
    expect(component.breedListOpen).toBeFalse();
    expect(component.breedStatus).toBe('Golden Retriever selected');

    // Open list, nothing highlighted (focus on a filled field): Enter only closes the list
    component.onBreedFocus();
    expect(component.breedListOpen).toBeTrue();
    expect(key('Enter').defaultPrevented).toBeTrue();
    expect(component.breedListOpen).toBeFalse();

    component.filterBreeds({ target: { value: 'lab' } });
    key('Escape');
    expect(component.breedListOpen).toBeFalse();
    expect(key('Enter').defaultPrevented).toBeFalse(); // closed list: Enter submits as usual
  });

  describe('photos and documents', () => {
    const photo = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
    const pdf = (name: string) => new File(['x'], name, { type: 'application/pdf' });
    const image = (id: number) => ({ id, image_url: `/storage/${id}.jpg`, is_primary: id === 1, display_order: id });
    const doc = (id: number) => ({ id, file_name: `${id}.pdf`, file_type: 'application/pdf', file_size: 1, file_url: `/api/documents/download/${id}?sig=a`, created_at: '' });
    let opened: string[];

    const fill = () => component.form.patchValue({
      name: 'Rex', breed_name: 'Beagle', pet_dob: '2024-03-02', gender: 'Male', weight: '12', location_name: 'Home',
    });

    beforeEach(() => {
      opened = [];
      const button = (kind: string) => ({ kind, open: () => opened.push(kind), exclude() {} });
      component.phoneButtons = [button('pet'), button('pet-document')] as any;
      dataService.createPet.and.returnValue(of({ id: 'p1', name: 'Rex' }));
      dataService.updatePet.and.callFake((_: string, body: any) => of({ id: 'p1', ...body }));
      dataService.uploadPetImage.and.returnValue(of({ images: [image(1)] }));
      dataService.uploadPetDocument.and.returnValue(of(doc(7)));
      component.ngOnInit();
    });

    it('Save uploads photos first, then documents, and closes', () => {
      fill();
      const order: string[] = [];
      dataService.uploadPetImage.and.callFake((_: string, f: File) => { order.push(f.name); return of({ images: [image(1)] }); });
      dataService.uploadPetDocument.and.callFake((_: string, f: File) => { order.push(f.name); return of(doc(7)); });
      component.imageFiles = [photo('a.jpg'), photo('b.jpg')];
      component.documentFiles = [pdf('vet.pdf')];
      component.submit();
      expect(order).toEqual(['a.jpg', 'b.jpg', 'vet.pdf']);
      expect(modalOpen.value).toBeFalse();
      expect(component.documentFiles).toEqual([]);
      expect(component.savedPet).toBeNull();
      expect(toastService.success).toHaveBeenCalledTimes(1);
    });

    it('a failed document is reported, the rest still upload', () => {
      fill();
      dataService.uploadPetDocument.and.returnValues(throwError(() => new Error('no')), of(doc(8)));
      component.documentFiles = [pdf('a.pdf'), pdf('b.pdf')];
      component.submit();
      expect(dataService.uploadPetDocument).toHaveBeenCalledTimes(2);
      expect(toastService.warning.calls.mostRecent().args[0]).toContain('1 document(s) could not be uploaded');
    });

    it('phone button on an incomplete form creates nothing and lists what is missing', () => {
      component.form.patchValue({ name: 'Rex', gender: 'Male', location_name: 'Home' });
      component.saveForPhone('pet-document');
      expect(dataService.createPet).not.toHaveBeenCalled();
      expect(component.phoneProblem('pet-document')).toBe('Fill in first: breed, date of birth, weight');
      expect(component.phoneProblem('pet')).toBe('');
      fill();
      expect(component.phoneProblem('pet-document')).toBe('');
    });

    it('phone button saves the pet once, uploads the picked files, then opens the code; Done does not create it again', () => {
      fill();
      component.imageFiles = [photo('a.jpg')];
      component.saveForPhone('pet');
      expect(component.savedPet).toEqual({ id: 'p1', name: 'Rex' });
      expect(component.imageFiles).toEqual([]);
      expect(component.storedPhotoIds).toEqual([1]);
      expect(opened).toEqual(['pet']);
      expect(modalOpen.value).toBeTrue();
      expect(component.isSaving).toBeFalse();

      component.submit();
      expect(dataService.createPet).toHaveBeenCalledTimes(1);
      expect(dataService.updatePet).not.toHaveBeenCalled();  // nothing was edited
      expect(modalOpen.value).toBeFalse();
    });

    it('edits after the early save are sent on Done; a failed update keeps the form open', () => {
      fill();
      component.saveForPhone('pet');
      component.form.patchValue({ weight: '13.5' });
      dataService.updatePet.and.returnValue(throwError(() => ({ message: 'Server error' })));
      component.submit();
      expect(modalOpen.value).toBeTrue();
      expect(component.isSaving).toBeFalse();

      dataService.updatePet.and.returnValue(of({ id: 'p1', name: 'Rex' }));
      component.submit();
      const [id, body] = dataService.updatePet.calls.mostRecent().args;
      expect(id).toBe('p1');
      expect(body).toEqual(jasmine.objectContaining({ weight: 13.5, breed_id: 1, location_id: 4, date_of_birth: '2024-03-02' }));
      expect(modalOpen.value).toBeFalse();
    });

    it('files that fail during the early save stay in the form', () => {
      fill();
      dataService.uploadPetImage.and.returnValue(throwError(() => new Error('no')));
      component.imageFiles = [photo('a.jpg')];
      component.saveForPhone('pet');
      expect(component.imageFiles.length).toBe(1);
      expect(toastService.warning).toHaveBeenCalledTimes(1);
      expect(opened).toEqual(['pet']);
    });

    it('closed while saving for the phone: no code, and the next Add Pet is empty', () => {
      fill();
      const response = new Subject<any>();
      dataService.createPet.and.returnValue(response);
      component.saveForPhone('pet');
      modalOpen.next(false);
      response.next({ id: 'p1', name: 'Rex' });
      expect(opened).toEqual([]);
      expect(component.savedPet).toBeNull();
      expect(toastService.success).toHaveBeenCalledTimes(1);
    });

    it('closing with X after the early save starts the next Add Pet empty', () => {
      fill();
      component.saveForPhone('pet');
      modalOpen.next(false);
      expect(component.savedPet).toBeNull();
      expect(component.form.value.name).toBeFalsy();
      expect(component.storedPhotos).toEqual([]);
    });

    it('picks up what the phone uploads, keeping known document links', () => {
      fill();
      component.documentFiles = [pdf('vet.pdf')];
      component.saveForPhone('pet-document');
      const known = component.storedDocuments[0];
      dataService.getPetDocuments.and.returnValue(of([{ ...doc(7), file_url: '/new-link' }, doc(8)]));
      component.syncDocuments();
      expect(component.storedDocumentIds).toEqual([7, 8]);
      expect(component.storedDocuments[0]).toBe(known);

      dataService.getPet.and.returnValue(of({ images: [image(1), image(2)] }));
      component.syncPhotos();
      expect(component.storedPhotoIds).toEqual([1, 2]);
    });

    it('a refresh in flight cannot undo a delete; a failed reorder is put back', async () => {
      fill();
      component.imageFiles = [photo('a.jpg')];
      dataService.uploadPetImage.and.returnValue(of({ images: [image(1), image(2)] }));
      component.saveForPhone('pet');
      const stale = new Subject<any>();
      dataService.getPet.and.returnValue(stale);
      component.syncPhotos();
      confirmService.confirm.and.resolveTo(true);
      dataService.deletePetImage.and.returnValue(of({ images: [image(1)] }));
      await component.removeStoredPhoto(component.storedPhotos[1]);
      stale.next({ images: [image(1), image(2)] });
      expect(component.storedPhotoIds).toEqual([1]);

      component.storedPhotos = [1, 2].map(id => ({ id, url: '', is_primary: id === 1 }));
      dataService.reorderPetImages.and.returnValue(throwError(() => new Error('no')));
      component.reorderStoredPhotos([component.storedPhotos[1], component.storedPhotos[0]]);
      expect(dataService.reorderPetImages).toHaveBeenCalledWith('p1', [2, 1]);
      expect(component.storedPhotoIds).toEqual([1, 2]);
    });

    it('after the early save picked files upload at once, so closing cannot lose them', () => {
      fill();
      component.saveForPhone('pet-document');
      component.onDocumentsPicked([pdf('late.pdf')]);
      expect(dataService.uploadPetDocument).toHaveBeenCalledTimes(1);
      expect(component.documentFiles).toEqual([]);
      expect(component.storedDocumentIds).toEqual([7]);
      expect(component.isSaving).toBeFalse();
      expect(modalOpen.value).toBeTrue();
    });

    it('a photo added while others upload is uploaded too', () => {
      fill();
      const first = new Subject<any>();
      dataService.uploadPetImage.and.returnValues(first, of({ images: [image(1), image(2)] }));
      component.imageFiles = [photo('a.jpg')];
      component.submit();
      component.onPhotosPicked([...component.imageFiles, photo('b.jpg')]);
      first.next({ images: [image(1)] });
      expect(dataService.uploadPetImage).toHaveBeenCalledTimes(2);
      expect(toastService.warning).not.toHaveBeenCalled();
    });

    it('does not save while documents are being converted', () => {
      fill();
      component.preparingDocuments = true;
      component.submit();
      component.saveForPhone('pet');
      expect(dataService.createPet).not.toHaveBeenCalled();
    });

    it('a late answer about the last pet does not reach the next form', async () => {
      fill();
      component.saveForPhone('pet');
      component.storedPhotos = [1, 2].map(id => ({ id, url: '', is_primary: id === 1 }));
      confirmService.confirm.and.resolveTo(true);
      const late = new Subject<any>();
      dataService.deletePetImage.and.returnValue(late);
      await component.removeStoredPhoto(component.storedPhotos[1]);
      component.submit();
      late.next({ images: [image(1)] });
      expect(component.storedPhotos).toEqual([]);
    });

    it('files added on the computer are not counted as received from the phone', () => {
      fill();
      component.saveForPhone('pet');
      const own: unknown[] = [];
      const button = (kind: string) => ({ kind, open() {}, exclude: (id: number) => own.push([kind, id]) });
      component.phoneButtons = [button('pet'), button('pet-document')] as any;
      dataService.uploadPetImage.and.returnValue(of({ images: [image(1), image(2)] }));
      component.onPhotosPicked([photo('b.jpg')]);
      component.onDocumentsPicked([pdf('late.pdf')]);
      expect(own).toEqual([['pet', 2], ['pet-document', 7]]);
    });

    it('a failed reorder keeps a photo that was uploaded meanwhile', () => {
      fill();
      component.saveForPhone('pet');
      component.storedPhotos = [1, 2].map(id => ({ id, url: '', is_primary: id === 1 }));
      const reorder = new Subject<any>();
      dataService.reorderPetImages.and.returnValue(reorder);
      dataService.getPet.and.returnValue(new Subject<any>());
      component.reorderStoredPhotos([component.storedPhotos[1], component.storedPhotos[0]]);
      dataService.uploadPetImage.and.returnValue(of({ images: [image(1), image(2), image(3)] }));
      component.onPhotosPicked([photo('c.jpg')]);
      reorder.error(new Error('no'));
      expect(component.storedPhotoIds).toEqual([1, 2, 3]);
    });

    it('leaving the page while saving for the phone opens no code', () => {
      fill();
      const created = new Subject<any>();
      dataService.createPet.and.returnValue(created);
      const open = jasmine.createSpy('open');
      component.phoneButtons = [{ kind: 'pet', open, exclude() {} }] as any;
      component.ngOnInit();
      component.saveForPhone('pet');
      component.ngOnDestroy();
      created.next({ id: 'p1', name: 'Rex' });
      expect(open).not.toHaveBeenCalled();
    });
  });
});
