/**
 * S357 (screens, owner 5/12): ONE icon per meaning, used by the page headers, the menu and the bottom bar — a student is
 * always the same picture, a group always another, money always the notes. New screens pick from here.
 */
import {
  AlertOctagon, Award, BadgePercent, Banknote, BookOpen, BriefcaseBusiness, CalendarDays, CalendarOff, ClipboardCheck, Contact,
  FileText, GraduationCap, Hourglass, Landmark, LayoutDashboard, ListChecks, Megaphone, MessageSquare, Receipt, ReceiptText,
  RefreshCcw, Settings2, Undo2, UserPlus, Users, UsersRound, Wallet, Archive,
} from 'lucide-react'
import type { HubKey } from '@/lib/navigation/sections'

export const ICONS = {
  home: LayoutDashboard,
  student: Users,
  group: UsersRound,
  instructor: GraduationCap,
  staff: BriefcaseBusiness,
  admission: UserPlus,
  attendance: ClipboardCheck,
  learning: BookOpen,
  results: Award,
  sessionReport: FileText,
  collection: Banknote,
  invoice: Receipt,
  expense: ReceiptText,
  wallet: Wallet,
  treasury: Landmark,
  refund: Undo2,
  discount: BadgePercent,
  crm: Contact,
  waiting: Hourglass,
  renewal: RefreshCcw,
  complaint: AlertOctagon,
  announcement: Megaphone,
  communication: MessageSquare,
  leave: CalendarDays,
  absence: CalendarOff,
  task: ListChecks,
  settings: Settings2,
  archive: Archive,
} as const

/** the menu sections: their icon (the same as the meaning above) */
export const HUB_ICON: Record<HubKey, (typeof ICONS)[keyof typeof ICONS]> = {
  home: ICONS.home, admissions: ICONS.admission, students: ICONS.student, learning: ICONS.learning, staff: ICONS.instructor,
  money: ICONS.collection, communication: ICONS.communication, admin: ICONS.settings,
}
