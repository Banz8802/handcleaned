'use client';

import React, { useState } from 'react';
import { AdminSidebar } from './AdminSidebar';
import { AdminHeader } from './AdminHeader';
import { usePathname } from 'next/navigation';

interface AdminLayoutShellProps {
  children: React.ReactNode;
  userEmail?: string;
  userName?: string;
}

const PAGE_TITLES: Record<string, { title: string; subtitle: string }> = {
  '/admin/dashboard': {
    title: 'Business Overview',
    subtitle: 'Real-time performance metrics and recent customer bookings',
  },
  '/dashboard': {
    title: 'Business Overview',
    subtitle: 'Real-time performance metrics and recent customer bookings',
  },
  '/admin/bookings': {
    title: 'Booking Management',
    subtitle: 'Filter, search, inspect, and update cleaning service requests',
  },
  '/bookings': {
    title: 'Booking Management',
    subtitle: 'Filter, search, inspect, and update cleaning service requests',
  },
  '/admin/transactions': {
    title: 'Transaction History',
    subtitle: 'Financial logs, payment statuses, and revenue breakdown',
  },
  '/transactions': {
    title: 'Transaction History',
    subtitle: 'Financial logs, payment statuses, and revenue breakdown',
  },
  '/admin/reports': {
    title: 'Reports & Export',
    subtitle: 'Export business transactions to CSV for accounting and analytics',
  },
  '/reports': {
    title: 'Reports & Export',
    subtitle: 'Export business transactions to CSV for accounting and analytics',
  },
  '/admin/pricelist': {
    title: 'Price List & PDF Export',
    subtitle: 'Customize rate cards, edit service prices, and export branded PDF rate cards',
  },
  '/pricelist': {
    title: 'Price List & PDF Export',
    subtitle: 'Customize rate cards, edit service prices, and export branded PDF rate cards',
  },
  '/admin/pricing': {
    title: 'Formula & Rate Settings',
    subtitle: 'Bathroom rules, bedroom surcharges, and base hourly calculations',
  },
  '/pricing': {
    title: 'Formula & Rate Settings',
    subtitle: 'Bathroom rules, bedroom surcharges, and base hourly calculations',
  },
  '/admin/content': {
    title: 'Website Content',
    subtitle: 'Manage landing page copy, images, and public website features',
  },
  '/content': {
    title: 'Website Content',
    subtitle: 'Manage landing page copy, images, and public website features',
  },
  '/admin/seo': {
    title: 'SEO Management',
    subtitle: 'Manage search metadata and page headings for the public website',
  },
  '/seo': {
    title: 'SEO Management',
    subtitle: 'Manage search metadata and page headings for the public website',
  },
  '/admin/landing-pages': {
    title: 'Landing Page Management',
    subtitle: 'Create, edit, preview, and publish SEO-ready website pages',
  },
  '/landing-pages': {
    title: 'Landing Page Management',
    subtitle: 'Create, edit, preview, and publish SEO-ready website pages',
  },
  '/admin/account': {
    title: 'Account Settings',
    subtitle: 'Manage your Handcleaned Admin account password',
  },
  '/account': {
    title: 'Account Settings',
    subtitle: 'Manage your Handcleaned Admin account password',
  },
};

export function AdminLayoutShell({ children, userEmail, userName }: AdminLayoutShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  // If on login page, render clean full-screen view without admin chrome
  if (
    pathname === '/admin/login' ||
    pathname === '/login' ||
    pathname === '/admin/reset-password' ||
    pathname === '/reset-password'
  ) {
    return <>{children}</>;
  }

  let nestedPageTitleKey: string | null = null;
  if (pathname?.startsWith('/seo/')) nestedPageTitleKey = '/seo';
  else if (pathname?.startsWith('/admin/seo/')) nestedPageTitleKey = '/admin/seo';
  else if (pathname?.startsWith('/landing-pages/')) nestedPageTitleKey = '/landing-pages';
  else if (pathname?.startsWith('/admin/landing-pages/')) nestedPageTitleKey = '/admin/landing-pages';
  const pageInfo = PAGE_TITLES[pathname || ''] ||
    (nestedPageTitleKey
      ? PAGE_TITLES[nestedPageTitleKey]
      : {
          title: 'Admin CRM',
          subtitle: 'Handcleaned Management System',
        });

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col text-[#1A2E44]">
      {/* Sidebar */}
      <AdminSidebar
        userEmail={userEmail}
        userName={userName}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
      />

      {/* Main Content Area */}
      <div className="flex-1 lg:ml-64 flex flex-col min-w-0">
        <AdminHeader
          title={pageInfo.title}
          subtitle={pageInfo.subtitle}
          onToggleMobileMenu={() => setMobileOpen(!mobileOpen)}
        />
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
