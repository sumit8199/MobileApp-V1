import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import {
  IonHeader,
  IonIcon,
  IonToolbar,
  AlertController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { leafOutline, logOutOutline } from 'ionicons/icons';
import { SqlConnectionService, AuthService } from '@core/services';

@Component({
  selector: 'app-header',
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.scss'],
  standalone: true,
  imports: [CommonModule, IonIcon, IonHeader, IonToolbar],
})
export class HeaderComponent implements OnInit {
  private sqlConnectionService = inject(SqlConnectionService);
  public authService = inject(AuthService);
  private alertCtrl = inject(AlertController);
  private router = inject(Router);

  public currentUser = this.authService.currentUser;

  constructor() {
    addIcons({ leafOutline, logOutOutline });
  }

  ngOnInit(): void {
    this.sqlConnectionService.checkConnections().subscribe();
  }

  navigateToSettings(): void {
    this.router.navigate(['/tabs/tab4']);
  }

  async logout(): Promise<void> {
    const alert = await this.alertCtrl.create({
      header: 'Sign Out',
      message: 'Do you want to sign out of SuvarnaCare?',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Sign Out',
          role: 'destructive',
          handler: () => this.authService.logout(),
        },
      ],
    });
    await alert.present();
  }
}
