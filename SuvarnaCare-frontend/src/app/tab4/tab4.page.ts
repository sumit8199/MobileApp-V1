import { Component, OnInit, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonContent, IonIcon, AlertController } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  logOutOutline,
  personCircleOutline,
  shieldCheckmarkOutline,
  mailOutline,
  serverOutline,
} from 'ionicons/icons';
import { HeaderComponent } from '../shared/components/header/header.component';
import { DoctorCardComponent } from './components/doctor-card/doctor-card.component';
import { ClinicInfoComponent } from './components/clinic-info/clinic-info.component';
import { ThemeSelectorComponent } from './components/theme-selector/theme-selector.component';
import { AppInfoComponent } from './components/app-info/app-info.component';
import { ScheduleSectionComponent } from './components/schedule-section/schedule-section.component';
import {
  PatientApiService,
  ReminderApiService,
  AuthService,
  SqlConnectionService,
} from '@core/services';

@Component({
  selector: 'app-tab4',
  templateUrl: './tab4.page.html',
  styleUrls: ['./tab4.page.scss'],
  standalone: true,
  imports: [
    IonContent,
    IonIcon,
    CommonModule,
    FormsModule,
    HeaderComponent,
    DoctorCardComponent,
    ClinicInfoComponent,
    ThemeSelectorComponent,
    ScheduleSectionComponent,
    AppInfoComponent,
  ],
})
export class Tab4Page implements OnInit {
  private patientApiService = inject(PatientApiService);
  private reminderApiService = inject(ReminderApiService);
  private sqlConnectionService = inject(SqlConnectionService);
  public authService = inject(AuthService);
  private alertCtrl = inject(AlertController);

  public patients = this.patientApiService.patients;
  public pushyaDatesList = this.reminderApiService.pushyaDates;
  public dbStatus = this.sqlConnectionService.connectionStatus;

  public doctor = computed(() => {
    const user = this.authService.currentUser();
    if (user) {
      return {
        initials: user.initials || 'DR',
        name: user.name || (user.email ? `Dr. ${user.email.split('@')[0]}` : 'Dr. Meera Vaidya'),
        qualification: user.qualification || 'BAMS, MD (Ayurveda)',
        specialization: user.specialization || 'Suvarna Prashan Specialist',
        clinic: user.clinicName || 'Vaidya Ayurveda Clinic',
        phone: user.phone || '+91 9876500000',
        registration: user.registrationNo || 'AYUSH/MH/2014/0042',
      };
    }
    return {
      initials: 'MV',
      name: 'Dr. Meera Vaidya',
      qualification: 'BAMS, MD (Ayurveda)',
      specialization: 'Suvarna Prashan Specialist',
      clinic: 'Vaidya Ayurveda Clinic',
      phone: '+91 9876500000',
      registration: 'AYUSH/MH/2014/0042',
    };
  });

  public statistics = computed(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const totalPatients = this.patientApiService.totalPatients() || this.patients().length;
    const totalSessions = this.pushyaDatesList().length;
    const upcomingCount = this.pushyaDatesList().filter((p) => new Date(p.pushyaDate) >= today).length;

    return [
      { label: 'Patients', value: totalPatients.toString(), icon: 'people-outline' },
      { label: 'Sessions', value: totalSessions.toString(), icon: 'calendar-outline' },
      { label: 'Upcoming', value: upcomingCount.toString(), icon: 'medal-outline', gold: true },
    ];
  });

  constructor() {
    addIcons({
      logOutOutline,
      personCircleOutline,
      shieldCheckmarkOutline,
      mailOutline,
      serverOutline,
    });
  }

  ngOnInit(): void {
    this.patientApiService.loadPatients().subscribe();
    this.reminderApiService.loadPushyaDates().subscribe();
    this.sqlConnectionService.checkConnections().subscribe();
  }

  async confirmLogout(): Promise<void> {
    const alert = await this.alertCtrl.create({
      header: 'Sign Out',
      subHeader: 'Are you sure you want to sign out?',
      message: 'Your clinic records and schedules remain saved.',
      buttons: [
        { text: 'Cancel', role: 'cancel', cssClass: 'alert-btn-cancel' },
        {
          text: 'Sign Out',
          role: 'destructive',
          cssClass: 'alert-btn-logout',
          handler: () => this.authService.logout(),
        },
      ],
    });

    await alert.present();
  }
}
