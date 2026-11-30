import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { LandingPageView } from '@hisaab/ui';

export default function IndexScreen() {
  // Native apps have no marketing site. /app is the existing auth + role dashboard.
  // Redirect before paint so the landing page never flashes.
  if (Platform.OS === 'android' || Platform.OS === 'ios') {
    return <Redirect href="/app" />;
  }

  return <WebLandingScreen />;
}

function WebLandingScreen() {
  const router = useRouter();

  // Web SEO, OpenGraph, and JSON-LD schema injection
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Hisaab – Simple accounts for your store | Digital Ledger by Hitasoft';

      // Update or insert meta tags
      const updateMeta = (name: string, content: string, isProperty: boolean = false) => {
        const selector = isProperty ? `meta[property="${name}"]` : `meta[name="${name}"]`;
        let meta = document.querySelector(selector) as HTMLMetaElement | null;
        if (!meta) {
          meta = document.createElement('meta');
          if (isProperty) {
            meta.setAttribute('property', name);
          } else {
            meta.setAttribute('name', name);
          }
          document.head.appendChild(meta);
        }
        meta.setAttribute('content', content);
      };

      updateMeta(
        'description',
        'Keep track of customer credit, payments and outstanding balances with Hisaab. A simple digital ledger for shop owners and customers by Hitasoft Technology Solutions Pvt Ltd.'
      );
      updateMeta('keywords', 'hisaab, digital ledger, khata book, udhaar jama, credit debit, shop accounting, retail software, hitasoft');

      // OpenGraph
      updateMeta('og:title', 'Hisaab – Simple accounts for your store', true);
      updateMeta(
        'og:description',
        'Manage customer credit, payments and outstanding balances with ease. A modern digital ledger for Indian retailers and customers.',
        true
      );
      updateMeta('og:type', 'website', true);
      updateMeta('og:site_name', 'Hisaab by Hitasoft', true);

      // JSON-LD Structured Data
      const scriptId = 'hisaab-jsonld-schema';
      if (!document.getElementById(scriptId)) {
        const script = document.createElement('script');
        script.id = scriptId;
        script.type = 'application/ld+json';
        script.text = JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          name: 'Hisaab',
          operatingSystem: 'Android, Web',
          applicationCategory: 'BusinessApplication',
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'INR',
          },
          publisher: {
            '@type': 'Organization',
            name: 'Hitasoft Technology Solutions Pvt Ltd',
            url: 'https://hitasoft.com',
          },
          description:
            'Keep track of customer credit, payments and outstanding balances with Hisaab. A simple digital ledger for shop owners and customers.',
        });
        document.head.appendChild(script);
      }
    }
  }, []);

  const handleNavigate = (path: string) => {
    try {
      router.push(path as any);
    } catch (err) {
      console.warn('Navigation error:', err);
    }
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      setTimeout(() => {
        if (window.location.pathname !== path && window.location.pathname !== path + '/') {
          window.location.href = path;
        }
      }, 50);
    }
  };

  return (
    <LandingPageView
      onNavigateRetailer={() => handleNavigate('/retailer')}
      onNavigateCustomer={() => handleNavigate('/customer')}
      onNavigateAdmin={() => handleNavigate('/admin')}
      onNavigatePrivacy={() => handleNavigate('/privacy-policy')}
      onNavigateTerms={() => handleNavigate('/terms-and-conditions')}
      onNavigateDeletion={() => handleNavigate('/account-deletion')}
      onNavigateHelp={() => handleNavigate('/help-support')}
      onDownloadApp={() => {
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          window.open('/hisaab.apk', '_blank');
        }
      }}
    />
  );
}
