import { Component, input } from '@angular/core';
import { AvatarComponent } from '../avatar/avatar.component';
import { StatCardComponent } from '../stat-card/stat-card.component';

interface DoctorInfo {
  initials: string;
  name: string;
  qualification: string;
  specialization: string;
  clinic: string;
  phone: string;
  registration: string;
}

interface StatInfo {
  label: string;
  value: string;
  icon: string;
  gold?: boolean;
}

@Component({
  selector: 'app-doctor-card',
  templateUrl: './doctor-card.component.html',
  styleUrls: ['./doctor-card.component.scss'],
  standalone: true,
  imports: [AvatarComponent, StatCardComponent],
})
export class DoctorCardComponent {
  readonly doctor = input.required<DoctorInfo>();
  readonly statistics = input.required<StatInfo[]>();
}
