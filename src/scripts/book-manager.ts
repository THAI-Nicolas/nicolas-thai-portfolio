/**
 * BookManager - Gère l'animation du livre de présentation
 *
 * Gère :
 * - L'ouverture et le feuilletage du livre
 * - L'affichage des overlays de contenu pour chaque page
 * - La réinitialisation du livre lors de la fermeture
 */

import { audioManager, SoundName } from "./audio-manager";

export class BookManager {
  private overlay: HTMLElement | null = null;
  private bookCard: HTMLElement | null = null;
  private pages: NodeListOf<Element> | null = null;
  private presentationContainer: HTMLElement | null = null;
  private page2BackOverlay: HTMLElement | null = null;
  private page2BackOverlayRight: HTMLElement | null = null;
  private page3BackOverlay: HTMLElement | null = null;
  private page3BackOverlayRight: HTMLElement | null = null;

  private currentPage: number = 0;
  private totalPages: number = 0;
  private isOpened: boolean = false;
  private isAnimating: boolean = false; // Anti-spam pour les changements de page
  private retryCount: number = 0;
  private maxRetries: number = 2;
  // Permet de retirer listeners et observer à la destruction
  private abortController: AbortController = new AbortController();
  private observer: MutationObserver | null = null;

  constructor() {
    this.init();
  }

  /**
   * Initialise le gestionnaire de livre
   */
  private init(): void {
    if (this.abortController.signal.aborted) return;

    this.overlay = document.querySelector(".presentation-overlay");
    this.bookCard = document.getElementById("book-card");
    this.pages = document.querySelectorAll(".book-page");
    this.presentationContainer = document.querySelector(
      ".presentation-card-container"
    );
    this.page2BackOverlay = document.getElementById("page-2-back-overlay");
    this.page2BackOverlayRight = document.getElementById(
      "page-2-back-overlay-right"
    );
    this.page3BackOverlay = document.getElementById("page-3-back-overlay");
    this.page3BackOverlayRight = document.getElementById(
      "page-3-back-overlay-right"
    );

    if (!this.overlay || !this.bookCard) {
      if (this.retryCount < this.maxRetries) {
        this.retryCount++;
        setTimeout(() => this.init(), 100);
      }
      return;
    }

    this.totalPages = this.pages?.length || 0;

    this.setupEventListeners();
    this.setupObserver();
  }

  /**
   * Configure les event listeners
   */
  private setupEventListeners(): void {
    // Clic sur la carte pour tourner les pages
    this.bookCard?.addEventListener(
      "click",
      (e) => {
        e.stopPropagation();
        // Livre empilé : pas de feuilletage ; « Découvre mes compétences » descend aux compétences
        if (this.bookCard?.classList.contains("empile")) {
          if ((e.target as Element).closest(".discover-button")) {
            this.page2BackOverlay?.scrollIntoView({ behavior: "smooth", block: "start" });
          }
          return;
        }
        this.nextPage();
      },
      { signal: this.abortController.signal }
    );

    // Passage d'un mode à l'autre (rotation, redimensionnement) livre ouvert : on referme
    window.addEventListener(
      "resize",
      () => {
        if (this.isOpened && this.bookCard?.classList.contains("empile") !== this.isStacked()) {
          this.reset();
        }
      },
      { signal: this.abortController.signal }
    );
  }

  /**
   * Mode empilé (écran trop étroit pour le livre ouvert à taille réelle), décidé en CSS (--empile)
   */
  private isStacked(): boolean {
    return !!this.bookCard && getComputedStyle(this.bookCard).getPropertyValue("--empile").trim() === "1";
  }

  /**
   * Ouvre le livre en mode empilé : toutes les pages visibles les unes sous les autres
   */
  private openStacked(): void {
    audioManager.play(SoundName.BOOK_OPEN);
    this.bookCard?.classList.add("opened", "empile");
    this.isOpened = true;
    this.currentPage = 1;
    this.presentationContainer?.classList.remove("hidden");
    [this.page2BackOverlay, this.page2BackOverlayRight, this.page3BackOverlay, this.page3BackOverlayRight]
      .forEach((el) => el?.classList.add("visible"));
    this.bookCard?.closest(".presentation-container")?.scrollTo(0, 0);
  }

  /**
   * Configure l'observer pour réinitialiser le livre à la fermeture
   */
  private setupObserver(): void {
    if (!this.overlay) return;

    this.observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (
          mutation.attributeName === "class" ||
          mutation.attributeName === "style"
        ) {
          const isVisible = !this.overlay?.classList.contains("opacity-0");

          if (!isVisible && this.currentPage > 0) {
            this.reset();
          }
        }
      });
    });

    this.observer.observe(this.overlay, {
      attributes: true,
      attributeFilter: ["class", "style"],
    });
  }

  /**
   * Passe à la page suivante
   */
  private nextPage(): void {
    if (!this.bookCard || !this.pages) return;

    // Empêcher le spam de clics
    if (this.isAnimating) {
      return;
    }

    if (this.currentPage === 0 && this.isStacked()) {
      this.openStacked();
      return;
    }

    if (this.currentPage < this.totalPages) {
      this.isAnimating = true;

      // Au premier clic, centrer le livre ET tourner la première page
      if (this.currentPage === 0) {
        audioManager.play(SoundName.BOOK_OPEN);
        this.bookCard.classList.add("opened");
        this.isOpened = true;
        this.pages[0].classList.add("flipped");
        this.currentPage++;

        if (this.presentationContainer) {
          this.presentationContainer.classList.remove("hidden");
        }
      } else {
        // Cacher le contenu avant de tourner la page
        if (this.presentationContainer && this.currentPage === 1) {
          this.presentationContainer.classList.add("hidden");
        }

        // Pour les pages suivantes
        audioManager.play(SoundName.BOOK_PAGE_TURN);
        const pageToFlip = this.pages[this.currentPage];
        pageToFlip.classList.add("flipped");
        this.currentPage++;

        this.updateOverlays();
      }

      // Débloquer après 1 seconde
      setTimeout(() => {
        this.isAnimating = false;
      }, 1000);
    } else {
      // Retour au début
      this.isAnimating = true;
      audioManager.play(SoundName.BOOK_CLOSE);
      this.reset();

      // Débloquer après l'animation de fermeture
      setTimeout(() => {
        this.isAnimating = false;
      }, 1000);
    }
  }

  /**
   * Met à jour l'affichage des overlays en fonction de la page actuelle
   */
  private updateOverlays(): void {
    // Afficher l'overlay page 2 UNIQUEMENT après le flip de la page 2
    if (this.currentPage === 2 && this.page2BackOverlay) {
      setTimeout(() => {
        this.page2BackOverlay?.classList.add("visible");
      }, 600);
    } else if (this.currentPage !== 2 && this.page2BackOverlay) {
      this.page2BackOverlay.classList.remove("visible");
    }

    // Afficher l'overlay Design en même temps
    if (this.currentPage === 2 && this.page2BackOverlayRight) {
      setTimeout(() => {
        this.page2BackOverlayRight?.classList.add("visible");
      }, 200);
    } else if (this.currentPage !== 2 && this.page2BackOverlayRight) {
      this.page2BackOverlayRight.classList.remove("visible");
    }

    // Afficher l'overlay Gestion de projet
    if (this.currentPage === 3 && this.page3BackOverlay) {
      setTimeout(() => {
        this.page3BackOverlay?.classList.add("visible");
      }, 600);
    } else if (this.currentPage !== 3 && this.page3BackOverlay) {
      this.page3BackOverlay.classList.remove("visible");
    }

    // Afficher l'overlay Audiovisuel en même temps
    if (this.currentPage === 3 && this.page3BackOverlayRight) {
      setTimeout(() => {
        this.page3BackOverlayRight?.classList.add("visible");
      }, 200);
    } else if (this.currentPage !== 3 && this.page3BackOverlayRight) {
      this.page3BackOverlayRight.classList.remove("visible");
    }
  }

  /**
   * Réinitialise le livre à son état initial
   */
  private reset(): void {
    // Cacher IMMÉDIATEMENT tous les overlays avant l'animation
    if (this.page2BackOverlay) {
      this.page2BackOverlay.classList.remove("visible");
    }

    if (this.page2BackOverlayRight) {
      this.page2BackOverlayRight.classList.remove("visible");
    }

    if (this.page3BackOverlay) {
      this.page3BackOverlay.classList.remove("visible");
    }

    if (this.page3BackOverlayRight) {
      this.page3BackOverlayRight.classList.remove("visible");
    }

    // Ensuite réinitialiser les pages
    this.pages?.forEach((page) => page.classList.remove("flipped"));
    this.bookCard?.classList.remove("opened", "empile");
    this.currentPage = 0;
    this.isOpened = false;

    if (this.presentationContainer) {
      this.presentationContainer.classList.add("hidden");
    }
  }

  /**
   * Retourne la page actuelle
   */
  public getCurrentPage(): number {
    return this.currentPage;
  }

  /**
   * Vérifie si le livre est ouvert
   */
  public isBookOpened(): boolean {
    return this.isOpened;
  }

  /**
   * Retire listeners et observer posés par cette instance
   * (à appeler avant d'en recréer une après une navigation View Transitions)
   */
  public destroy(): void {
    this.abortController.abort();
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
  }
}
