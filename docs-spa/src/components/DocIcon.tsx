import React from 'react';
import {
  Compass,
  Server,
  Network,
  Palette,
  ShieldCheck,
  Building2,
  Pizza,
  Boxes,
  Store,
  Calculator,
  Flame,
  Smartphone,
  Bike,
  Gift,
  MessageSquare,
  Megaphone,
  Users,
  Receipt,
} from 'lucide-react';
import type { DocIconName } from '../types/docs';

const ICON_MAP: Record<DocIconName, React.ComponentType<{ size?: number; strokeWidth?: number }>> = {
  compass: Compass,
  server: Server,
  network: Network,
  palette: Palette,
  shield: ShieldCheck,
  building: Building2,
  pizza: Pizza,
  boxes: Boxes,
  store: Store,
  calculator: Calculator,
  flame: Flame,
  smartphone: Smartphone,
  bike: Bike,
  gift: Gift,
  message: MessageSquare,
  megaphone: Megaphone,
  users: Users,
  receipt: Receipt,
};

interface DocIconProps {
  name: DocIconName;
  size?: number;
}

export const DocIcon: React.FC<DocIconProps> = ({ name, size = 16 }) => {
  const Icon = ICON_MAP[name];
  return <Icon size={size} strokeWidth={1.5} aria-hidden="true" />;
};
