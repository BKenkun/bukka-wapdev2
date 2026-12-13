import { prisma } from "@/lib/prisma"
import {
  DEFAULT_LOCALE,
  isSupportedLocale,
  resolveLocale,
  type AppLocale,
} from "@/lib/i18n/config"

const EMAIL_INTL_TAGS: Record<AppLocale, string> = {
  en: "en-US",
  es: "es-ES",
  fr: "fr-FR",
  de: "de-DE",
  pt: "pt-PT",
  it: "it-IT",
  ja: "ja-JP",
}

export function getEmailLocaleTag(locale?: AppLocale | string | null): string {
  const normalized = resolveLocale(locale)
  return EMAIL_INTL_TAGS[normalized] || "en-US"
}

/**
 * Resolves the target email language from an explicit override or the recipient's saved User.locale.
 * Safe against DB errors and unknown recipients (always falls back to "en").
 */
export async function resolveRecipientLocale(
  email: string,
  explicitLocale?: AppLocale | string | null
): Promise<AppLocale> {
  if (explicitLocale && isSupportedLocale(explicitLocale)) {
    return explicitLocale
  }

  const normalizedEmail = email.trim().toLowerCase()
  if (!normalizedEmail) return DEFAULT_LOCALE

  try {
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { locale: true },
    })
    if (user?.locale && isSupportedLocale(user.locale)) {
      return user.locale
    }
  } catch (err) {
    console.warn("[email-i18n] Failed to resolve recipient locale:", err)
  }

  return DEFAULT_LOCALE
}

const LOCALIZED_SUBJECTS: Record<string, Record<AppLocale, string>> = {
  "auth/verify-email": {
    en: "Verify your email",
    es: "Verifica tu correo electrónico",
    fr: "Vérifiez votre adresse e-mail",
    de: "Bestätige deine E-Mail-Adresse",
    pt: "Verifique o seu e-mail",
    it: "Verifica il tuo indirizzo email",
    ja: "メールアドレスを確認してください",
  },
  "auth/welcome": {
    en: "Welcome to BUKKAKERY",
    es: "Bienvenido a BUKKAKERY",
    fr: "Bienvenue sur BUKKAKERY",
    de: "Willkommen bei BUKKAKERY",
    pt: "Bem-vindo à BUKKAKERY",
    it: "Benvenuto su BUKKAKERY",
    ja: "BUKKAKERYへようこそ",
  },
  "auth/reset-password": {
    en: "Reset your password",
    es: "Restablece tu contraseña",
    fr: "Réinitialisez votre mot de passe",
    de: "Passwort zurücksetzen",
    pt: "Redefina a sua palavra-passe",
    it: "Reimposta la tua password",
    ja: "パスワードをリセット",
  },
  "auth/password-changed": {
    en: "Your password has been changed",
    es: "Tu contraseña ha sido cambiada",
    fr: "Votre mot de passe a été modifié",
    de: "Dein Passwort wurde geändert",
    pt: "A sua palavra-passe foi alterada",
    it: "La tua password è stata modificata",
    ja: "パスワードが変更されました",
  },
  "orders/confirmation": {
    en: "Order confirmation #{orderNumber}",
    es: "Confirmación de pedido #{orderNumber}",
    fr: "Confirmation de commande #{orderNumber}",
    de: "Bestellbestätigung #{orderNumber}",
    pt: "Confirmação de encomenda #{orderNumber}",
    it: "Conferma ordine #{orderNumber}",
    ja: "ご注文確認 #{orderNumber}",
  },
  "orders/payment-received": {
    en: "Payment received - Order #{orderNumber}",
    es: "Pago recibido - Pedido #{orderNumber}",
    fr: "Paiement reçu - Commande #{orderNumber}",
    de: "Zahlung erhalten - Bestellung #{orderNumber}",
    pt: "Pagamento recebido - Encomenda #{orderNumber}",
    it: "Pagamento ricevuto - Ordine #{orderNumber}",
    ja: "お支払い確認済み - ご注文 #{orderNumber}",
  },
  "orders/processing": {
    en: "Your order is being processed",
    es: "Tu pedido se está procesando",
    fr: "Votre commande est en cours de traitement",
    de: "Deine Bestellung wird bearbeitet",
    pt: "A sua encomenda está a ser processada",
    it: "Il tuo ordine è in lavorazione",
    ja: "ご注文を処理中です",
  },
  "orders/shipped": {
    en: "Your order has been shipped",
    es: "Tu pedido ha sido enviado",
    fr: "Votre commande a été expédiée",
    de: "Deine Bestellung wurde versandt",
    pt: "A sua encomenda foi enviada",
    it: "Il tuo ordine è stato spedito",
    ja: "ご注文が発送されました",
  },
  "orders/delivered": {
    en: "Your order has been delivered",
    es: "Tu pedido ha sido entregado",
    fr: "Votre commande a été livrée",
    de: "Deine Bestellung wurde zugestellt",
    pt: "A sua encomenda foi entregue",
    it: "Il tuo ordine è stato consegnato",
    ja: "ご注文が配達されました",
  },
  "orders/cancelled": {
    en: "Order cancelled",
    es: "Pedido cancelado",
    fr: "Commande annulée",
    de: "Bestellung storniert",
    pt: "Encomenda cancelada",
    it: "Ordine annullato",
    ja: "ご注文がキャンセルされました",
  },
  "orders/payment-failed": {
    en: "Problem with your payment",
    es: "Problema con tu pago",
    fr: "Problème avec votre paiement",
    de: "Problem mit deiner Zahlung",
    pt: "Problema com o seu pagamento",
    it: "Problema con il tuo pagamento",
    ja: "お支払いに問題が発生しました",
  },
  "subscriptions/activated": {
    en: "Your subscription is active",
    es: "Tu suscripción está activa",
    fr: "Votre abonnement est actif",
    de: "Dein Abonnement ist aktiv",
    pt: "A sua subscrição está ativa",
    it: "Il tuo abbonamento è attivo",
    ja: "サブスクリプションが有効になりました",
  },
  "subscriptions/renewal-reminder": {
    en: "Your subscription expires soon",
    es: "Tu suscripción vence pronto",
    fr: "Votre abonnement expire bientôt",
    de: "Dein Abonnement läuft bald ab",
    pt: "A sua subscrição expira em breve",
    it: "Il tuo abbonamento scade a breve",
    ja: "サブスクリプションの更新時期が近づいています",
  },
  "subscriptions/renewed": {
    en: "Subscription renewed",
    es: "Suscripción renovada",
    fr: "Abonnement renouvelé",
    de: "Abonnement verlängert",
    pt: "Subscrição renovada",
    it: "Abbonamento rinnovato",
    ja: "サブスクリプションが更新されました",
  },
  "subscriptions/cancelled": {
    en: "Subscription cancelled",
    es: "Suscripción cancelada",
    fr: "Abonnement annulé",
    de: "Abonnement gekündigt",
    pt: "Subscrição cancelada",
    it: "Abbonamento annullato",
    ja: "サブスクリプションがキャンセルされました",
  },
  "subscriptions/expired": {
    en: "Your subscription has expired",
    es: "Tu suscripción ha caducado",
    fr: "Votre abonnement a expiré",
    de: "Dein Abonnement ist abgelaufen",
    pt: "A sua subscrição expirou",
    it: "Il tuo abbonamento è scaduto",
    ja: "サブスクリプションの有効期限が切れました",
  },
  "subscriptions/upgrade": {
    en: "Upgrade confirmed",
    es: "Mejora de plan confirmada",
    fr: "Mise à niveau confirmée",
    de: "Upgrade bestätigt",
    pt: "Upgrade confirmado",
    it: "Upgrade confermato",
    ja: "プランのアップグレードが確認されました",
  },
  "subscriptions/downgrade": {
    en: "Plan change confirmed",
    es: "Cambio de plan confirmado",
    fr: "Changement de forfait confirmé",
    de: "Tarifwechsel bestätigt",
    pt: "Alteração de plano confirmada",
    it: "Cambio piano confermato",
    ja: "プラン変更が確認されました",
  },
  "subscriptions/payment-failed": {
    en: "Problem with your subscription payment",
    es: "Problema con el pago de tu suscripción",
    fr: "Problème avec le paiement de votre abonnement",
    de: "Problem mit deiner Abo-Zahlung",
    pt: "Problema com o pagamento da sua subscrição",
    it: "Problema con il pagamento del tuo abbonamento",
    ja: "サブスクリプションのお支払いに問題が発生しました",
  },
  "casting/received": {
    en: "We have received your application",
    es: "Hemos recibido tu solicitud",
    fr: "Nous avons bien reçu votre candidature",
    de: "Wir haben deine Bewerbung erhalten",
    pt: "Recebemos a sua candidatura",
    it: "Abbiamo ricevuto la tua candidatura",
    ja: "ご応募を受け付けました",
  },
  "casting/reviewing": {
    en: "Your application is under review",
    es: "Tu solicitud está en revisión",
    fr: "Votre candidature est en cours d'examen",
    de: "Deine Bewerbung wird geprüft",
    pt: "A sua candidatura está em análise",
    it: "La tua candidatura è in fase di valutazione",
    ja: "ご応募を審査中です",
  },
  "casting/accepted": {
    en: "Your application has been accepted",
    es: "Tu solicitud ha sido aceptada",
    fr: "Votre candidature a été acceptée",
    de: "Deine Bewerbung wurde angenommen",
    pt: "A sua candidatura foi aceite",
    it: "La tua candidatura è stata accettata",
    ja: "ご応募が承認されました",
  },
  "casting/rejected": {
    en: "Update on your application",
    es: "Actualización sobre tu solicitud",
    fr: "Mise à jour concernant votre candidature",
    de: "Update zu deiner Bewerbung",
    pt: "Atualização sobre a sua candidatura",
    it: "Aggiornamento sulla tua candidatura",
    ja: "ご応募に関するお知らせ",
  },
  "casting/campaign-opened": {
    en: "Casting Open: {campaignName} — Apply Now!",
    es: "Casting abierto: {campaignName} — ¡Postúlate ahora!",
    fr: "Casting ouvert : {campaignName} — Postulez maintenant !",
    de: "Casting geöffnet: {campaignName} — Jetzt bewerben!",
    pt: "Casting aberto: {campaignName} — Candidate-se já!",
    it: "Casting aperto: {campaignName} — Candidati ora!",
    ja: "キャスティング受付開始：{campaignName} — 今すぐ応募！",
  },
  "casting/campaign-closed": {
    en: "Casting Closed: {campaignName} — Next Steps",
    es: "Casting cerrado: {campaignName} — Próximos pasos",
    fr: "Casting clôturé : {campaignName} — Prochaines étapes",
    de: "Casting geschlossen: {campaignName} — Nächste Schritte",
    pt: "Casting encerrado: {campaignName} — Próximos passos",
    it: "Casting chiuso: {campaignName} — Prossimi passi",
    ja: "キャスティング受付終了：{campaignName} — 今後の流れ",
  },
  "performer/available": {
    en: "{performerName} is now available on BUKKAKERY!",
    es: "¡{performerName} ya está disponible en BUKKAKERY!",
    fr: "{performerName} est maintenant disponible sur BUKKAKERY !",
    de: "{performerName} ist jetzt auf BUKKAKERY verfügbar!",
    pt: "{performerName} já está disponível na BUKKAKERY!",
    it: "{performerName} è ora disponibile su BUKKAKERY!",
    ja: "{performerName} がBUKKAKERYで公開されました！",
  },
  "performer/creator-invite": {
    en: "Your access to the BUKKAKERY Creator Portal",
    es: "Tu acceso al Portal de Creadoras de BUKKAKERY",
    fr: "Votre accès au Portail Créatrices de BUKKAKERY",
    de: "Dein Zugang zum BUKKAKERY Creator-Portal",
    pt: "O seu acesso ao Portal de Criadoras da BUKKAKERY",
    it: "Il tuo accesso al Portale Creator di BUKKAKERY",
    ja: "BUKKAKERY クリエイターポータルへのご案内",
  },
  "performer/payout-update": {
    en: "Update on your BUKKAKERY payout request",
    es: "Actualización de tu solicitud de pago en BUKKAKERY",
    fr: "Mise à jour de votre demande de paiement BUKKAKERY",
    de: "Update zu deiner BUKKAKERY-Auszahlungsanfrage",
    pt: "Atualização do seu pedido de pagamento na BUKKAKERY",
    it: "Aggiornamento sulla tua richiesta di pagamento BUKKAKERY",
    ja: "BUKKAKERY 支払い申請の更新",
  },
  "video/available": {
    en: "NEW SCENE: {videoTitle} is now live on BUKKAKERY!",
    es: "NUEVA ESCENA: ¡{videoTitle} ya está disponible en BUKKAKERY!",
    fr: "NOUVELLE SCÈNE : {videoTitle} est maintenant en ligne sur BUKKAKERY !",
    de: "NEUE SZENE: {videoTitle} ist jetzt auf BUKKAKERY live!",
    pt: "NOVA CENA: {videoTitle} já está disponível na BUKKAKERY!",
    it: "NUOVA SCENA: {videoTitle} è ora online su BUKKAKERY!",
    ja: "新作シーン：{videoTitle} がBUKKAKERYで公開されました！",
  },
  "product/available": {
    en: "NEW DROP: {productName} is now available in the BUKKAKERY Shop!",
    es: "NUEVO LANZAMIENTO: ¡{productName} ya está disponible en la tienda BUKKAKERY!",
    fr: "NOUVEAUTÉ : {productName} est disponible dans la boutique BUKKAKERY !",
    de: "NEUHEIT: {productName} ist jetzt im BUKKAKERY Shop verfügbar!",
    pt: "NOVIDADE: {productName} já está disponível na loja BUKKAKERY!",
    it: "NOVITÀ: {productName} è ora disponibile nello shop BUKKAKERY!",
    ja: "新着アイテム：{productName} がBUKKAKERYショップで発売開始！",
  },
  "preferences/manage-link": {
    en: "Manage your BUKKAKERY email preferences",
    es: "Gestiona tus preferencias de correo de BUKKAKERY",
    fr: "Gérez vos préférences e-mail BUKKAKERY",
    de: "Verwalte deine BUKKAKERY E-Mail-Einstellungen",
    pt: "Gira as suas preferências de e-mail BUKKAKERY",
    it: "Gestisci le tue preferenze email BUKKAKERY",
    ja: "BUKKAKERY メール受信設定の管理",
  },
}

export function getLocalizedEmailSubject(
  template: string,
  locale: AppLocale,
  variables: Record<string, string> = {}
): string | null {
  const entry = LOCALIZED_SUBJECTS[template]
  if (!entry) return null
  let subject = entry[locale] || entry.en
  Object.entries(variables).forEach(([key, value]) => {
    subject = subject.replace(new RegExp(`\\{${key}\\}|#\\{${key}\\}`, "g"), value)
  })
  return subject
}

export interface EmailCopyBundle {
  base: {
    notificationLine1: string
    notificationLine2: string
    transactionalLine1: string
    transactionalLine2: string
    managePreferences: string
    unsubscribeOneClick: string
    privacy: string
    terms: string
    contact: string
    allRightsReserved: string
  }
  greeting: (name?: string | null) => string
  regards: string
  teamName: string
  verifyEmail: {
    preview: string
    heading: string
    body: string
    cta: string
    expires: string
    fallback: string
  }
  welcome: {
    preview: string
    heading: string
    body: string
    featuresTitle: string
    features: [string, string, string, string]
    browseVideos: string
    unlimitedText: string
    viewPlans: string
    questions: string
  }
  resetPassword: {
    preview: string
    heading: string
    body: string
    cta: string
    expiresWarning: string
    securityNotice: string
    fallback: string
  }
  passwordChanged: {
    preview: string
    heading: string
    confirmedPrefix: string
    secureBox: string
    notMeNotice: string
    resetLink: string
    tipsTitle: string
    tips: [string, string, string]
  }
  orderConfirmation: {
    preview: (orderNumber: string) => string
    heading: string
    body: string
    orderLabel: (orderNumber: string) => string
    estimatedDelivery: string
    products: string
    quantity: string
    subtotal: string
    discount: string
    shipping: string
    free: string
    total: string
    shippingAddress: string
    viewOrder: string
    questions: string
  }
  orderShipped: {
    preview: (orderNumber: string) => string
    heading: string
    bodyPrefix: string
    bodySuffix: string
    trackingTitle: string
    carrier: string
    trackingNumber: string
    estimatedDelivery: string
    trackShipment: string
    deliveryNotice: string
    questions: string
    viewOrderDetails: string
  }
  subscriptionActivated: {
    preview: (planName: string) => string
    heading: string
    bodyPrefix: string
    bodySuffix: string
    activatedOn: (date: string) => string
    perMonth: string
    nextBilling: string
    featuresTitle: string
    browseVideos: string
    closing: string
  }
}

const EMAIL_COPY: Record<AppLocale, EmailCopyBundle> = {
  en: {
    base: {
      notificationLine1: "You received this notification from BUKKAKERY.",
      notificationLine2: "Update your email preferences or unsubscribe at any time below.",
      transactionalLine1: "This email was sent by BUKKAKERY.",
      transactionalLine2: "If you did not request this email, you can safely ignore it.",
      managePreferences: "Manage email preferences",
      unsubscribeOneClick: "Unsubscribe (1 click)",
      privacy: "Privacy",
      terms: "Terms",
      contact: "Contact",
      allRightsReserved: "All rights reserved.",
    },
    greeting: (name) => `Hi ${name || "there"},`,
    regards: "Best regards,",
    teamName: "The BUKKAKERY Team",
    verifyEmail: {
      preview: "Verify your email address to complete your registration",
      heading: "Verify Your Email",
      body: "Thanks for signing up for BUKKAKERY. To complete your registration and access all our exclusive content, please verify your email address by clicking the button below.",
      cta: "Verify Email",
      expires: "This link will expire in 24 hours. If you did not request this email, you can safely ignore it.",
      fallback: "If the button doesn't work, copy and paste this link into your browser:",
    },
    welcome: {
      preview: "Your account has been verified. Explore all our exclusive content.",
      heading: "Welcome to BUKKAKERY",
      body: "Your account has been successfully verified. You now have full access to our platform with the highest quality exclusive content.",
      featuresTitle: "What you can do now:",
      features: [
        "Browse our exclusive video collection",
        "Discover our performers",
        "Shop products in our store",
        "Subscribe for premium access",
      ],
      browseVideos: "Browse Videos",
      unlimitedText: "Want unlimited access to all our content? Check out our subscription plans to unlock exclusive videos, downloads, and much more.",
      viewPlans: "View subscription plans",
      questions: "If you have any questions, feel free to contact us.",
    },
    resetPassword: {
      preview: "You have requested to reset your password",
      heading: "Reset Your Password",
      body: "We received a request to reset the password for your BUKKAKERY account. If you did not make this request, you can ignore this email.",
      cta: "Reset Password",
      expiresWarning: "This link will expire in 1 hour for security reasons.",
      securityNotice: "If you did not request a password reset, someone may be trying to access your account. We recommend reviewing your account security.",
      fallback: "If the button doesn't work, copy and paste this link into your browser:",
    },
    passwordChanged: {
      preview: "Your password has been successfully updated",
      heading: "Password Updated",
      confirmedPrefix: "We confirm that your password was successfully updated on",
      secureBox: "Your account is secure. You can now sign in with your new password.",
      notMeNotice: "If you did not make this change, please immediately contact our support team or request a new password reset.",
      resetLink: "Reset password if this wasn't me",
      tipsTitle: "For your security, we recommend:",
      tips: [
        "Using unique passwords for each service",
        "Never sharing your password with anyone",
        "Signing out on public devices",
      ],
    },
    orderConfirmation: {
      preview: (n) => `Order confirmation #${n}`,
      heading: "Order Confirmed",
      body: "Thank you for your purchase! We've received your order and are preparing it for shipping. Below you'll find your order details.",
      orderLabel: (n) => `Order #${n}`,
      estimatedDelivery: "Estimated delivery",
      products: "Products",
      quantity: "Quantity",
      subtotal: "Subtotal",
      discount: "Discount",
      shipping: "Shipping",
      free: "FREE",
      total: "Total",
      shippingAddress: "Shipping Address",
      viewOrder: "View My Order",
      questions: "If you have any questions about your order, feel free to contact us.",
    },
    orderShipped: {
      preview: (n) => `Your order #${n} is on its way`,
      heading: "Your order is on its way",
      bodyPrefix: "Great news! Your order",
      bodySuffix: "has been shipped and is on its way to you.",
      trackingTitle: "Tracking Information",
      carrier: "Carrier",
      trackingNumber: "Tracking number",
      estimatedDelivery: "Estimated delivery",
      trackShipment: "Track Shipment",
      deliveryNotice: "You'll receive your package in the coming days. If you're not home, the carrier may leave a notice or attempt delivery at another time.",
      questions: "If you have any questions about your shipment, feel free to contact us.",
      viewOrderDetails: "View order details",
    },
    subscriptionActivated: {
      preview: (plan) => `Your ${plan} subscription is active`,
      heading: "Subscription Activated",
      bodyPrefix: "Welcome to the club! Your",
      bodySuffix: "subscription is now active and you have access to all exclusive content.",
      activatedOn: (d) => `Your subscription was successfully activated on ${d}`,
      perMonth: "/month",
      nextBilling: "Next billing date",
      featuresTitle: "You can now enjoy:",
      browseVideos: "Browse Exclusive Videos",
      closing: "Thank you for choosing BUKKAKERY. If you have any questions about your subscription, we're here to help.",
    },
  },
  es: {
    base: {
      notificationLine1: "Has recibido esta notificación de BUKKAKERY.",
      notificationLine2: "Actualiza tus preferencias de correo o cancela tu suscripción en cualquier momento.",
      transactionalLine1: "Este correo fue enviado por BUKKAKERY.",
      transactionalLine2: "Si no solicitaste este correo, puedes ignorarlo con tranquilidad.",
      managePreferences: "Gestionar preferencias de correo",
      unsubscribeOneClick: "Darse de baja (1 clic)",
      privacy: "Privacidad",
      terms: "Términos",
      contact: "Contacto",
      allRightsReserved: "Todos los derechos reservados.",
    },
    greeting: (name) => `Hola ${name || ""},`.replace(" ,", ","),
    regards: "Un saludo,",
    teamName: "El equipo de BUKKAKERY",
    verifyEmail: {
      preview: "Verifica tu correo electrónico para completar tu registro",
      heading: "Verifica tu correo electrónico",
      body: "Gracias por registrarte en BUKKAKERY. Para completar tu registro y acceder a todo nuestro contenido exclusivo, verifica tu dirección de correo haciendo clic en el siguiente botón.",
      cta: "Verificar correo",
      expires: "Este enlace caducará en 24 horas. Si no solicitaste este correo, puedes ignorarlo.",
      fallback: "Si el botón no funciona, copia y pega este enlace en tu navegador:",
    },
    welcome: {
      preview: "Tu cuenta ha sido verificada. Explora todo nuestro contenido exclusivo.",
      heading: "Bienvenido a BUKKAKERY",
      body: "Tu cuenta ha sido verificada correctamente. Ya tienes acceso completo a nuestra plataforma con contenido exclusivo de máxima calidad.",
      featuresTitle: "Lo que puedes hacer ahora:",
      features: [
        "Explorar nuestra colección exclusiva de vídeos",
        "Descubrir a nuestras actrices",
        "Comprar productos en nuestra tienda",
        "Suscribirte para acceso premium",
      ],
      browseVideos: "Explorar vídeos",
      unlimitedText: "¿Quieres acceso ilimitado a todo nuestro contenido? Descubre nuestros planes de suscripción para desbloquear vídeos exclusivos, descargas y mucho más.",
      viewPlans: "Ver planes de suscripción",
      questions: "Si tienes cualquier pregunta, no dudes en contactarnos.",
    },
    resetPassword: {
      preview: "Has solicitado restablecer tu contraseña",
      heading: "Restablece tu contraseña",
      body: "Recibimos una solicitud para restablecer la contraseña de tu cuenta de BUKKAKERY. Si no hiciste esta solicitud, puedes ignorar este correo.",
      cta: "Restablecer contraseña",
      expiresWarning: "Este enlace caducará en 1 hora por motivos de seguridad.",
      securityNotice: "Si no solicitaste restablecer tu contraseña, es posible que alguien esté intentando acceder a tu cuenta. Te recomendamos revisar tu seguridad.",
      fallback: "Si el botón no funciona, copia y pega este enlace en tu navegador:",
    },
    passwordChanged: {
      preview: "Tu contraseña se ha actualizado correctamente",
      heading: "Contraseña actualizada",
      confirmedPrefix: "Confirmamos que tu contraseña se actualizó correctamente el",
      secureBox: "Tu cuenta está protegida. Ya puedes iniciar sesión con tu nueva contraseña.",
      notMeNotice: "Si no realizaste este cambio, contacta de inmediato con nuestro equipo de soporte o solicita un nuevo restablecimiento.",
      resetLink: "Restablecer contraseña si no fui yo",
      tipsTitle: "Por tu seguridad, te recomendamos:",
      tips: [
        "Usar contraseñas únicas para cada servicio",
        "No compartir nunca tu contraseña con nadie",
        "Cerrar sesión en dispositivos públicos",
      ],
    },
    orderConfirmation: {
      preview: (n) => `Confirmación de pedido #${n}`,
      heading: "Pedido confirmado",
      body: "¡Gracias por tu compra! Hemos recibido tu pedido y lo estamos preparando para el envío. A continuación tienes todos los detalles.",
      orderLabel: (n) => `Pedido #${n}`,
      estimatedDelivery: "Entrega estimada",
      products: "Productos",
      quantity: "Cantidad",
      subtotal: "Subtotal",
      discount: "Descuento",
      shipping: "Envío",
      free: "GRATIS",
      total: "Total",
      shippingAddress: "Dirección de envío",
      viewOrder: "Ver mi pedido",
      questions: "Si tienes alguna duda sobre tu pedido, contáctanos sin problema.",
    },
    orderShipped: {
      preview: (n) => `Tu pedido #${n} está en camino`,
      heading: "Tu pedido está en camino",
      bodyPrefix: "¡Buenas noticias! Tu pedido",
      bodySuffix: "ya ha sido enviado y está en camino.",
      trackingTitle: "Información de seguimiento",
      carrier: "Transportista",
      trackingNumber: "Número de seguimiento",
      estimatedDelivery: "Entrega estimada",
      trackShipment: "Seguir envío",
      deliveryNotice: "Recibirás tu paquete en los próximos días. Si no estás en casa, el transportista dejará un aviso o volverá a intentarlo.",
      questions: "Si tienes alguna pregunta sobre tu envío, contáctanos.",
      viewOrderDetails: "Ver detalles del pedido",
    },
    subscriptionActivated: {
      preview: (plan) => `Tu suscripción ${plan} está activa`,
      heading: "Suscripción activada",
      bodyPrefix: "¡Bienvenido al club! Tu suscripción",
      bodySuffix: "ya está activa y tienes acceso a todo el contenido exclusivo.",
      activatedOn: (d) => `Tu suscripción se activó correctamente el ${d}`,
      perMonth: "/mes",
      nextBilling: "Próxima fecha de cobro",
      featuresTitle: "Ahora puedes disfrutar de:",
      browseVideos: "Ver vídeos exclusivos",
      closing: "Gracias por elegir BUKKAKERY. Si tienes alguna consulta sobre tu suscripción, estamos aquí para ayudarte.",
    },
  },
  fr: {
    base: {
      notificationLine1: "Vous avez reçu cette notification de BUKKAKERY.",
      notificationLine2: "Modifiez vos préférences e-mail ou désinscrivez-vous à tout moment ci-dessous.",
      transactionalLine1: "Cet e-mail a été envoyé par BUKKAKERY.",
      transactionalLine2: "Si vous n'êtes pas à l'origine de cette demande, vous pouvez l'ignorer.",
      managePreferences: "Gérer les préférences e-mail",
      unsubscribeOneClick: "Se désinscrire (1 clic)",
      privacy: "Confidentialité",
      terms: "Conditions",
      contact: "Contact",
      allRightsReserved: "Tous droits réservés.",
    },
    greeting: (name) => `Bonjour ${name || ""},`.replace(" ,", ","),
    regards: "Cordialement,",
    teamName: "L'équipe BUKKAKERY",
    verifyEmail: {
      preview: "Vérifiez votre adresse e-mail pour finaliser votre inscription",
      heading: "Vérifiez votre e-mail",
      body: "Merci de vous être inscrit sur BUKKAKERY. Pour finaliser votre inscription et accéder à tout notre contenu exclusif, veuillez vérifier votre adresse e-mail en cliquant ci-dessous.",
      cta: "Vérifier l'e-mail",
      expires: "Ce lien expirera dans 24 heures. Si vous n'avez pas demandé cet e-mail, vous pouvez l'ignorer.",
      fallback: "Si le bouton ne fonctionne pas, copiez et collez ce lien dans votre navigateur :",
    },
    welcome: {
      preview: "Votre compte a été vérifié. Découvrez tout notre contenu exclusif.",
      heading: "Bienvenue sur BUKKAKERY",
      body: "Votre compte a bien été vérifié. Vous avez désormais un accès complet à notre plateforme et à nos contenus exclusifs haute qualité.",
      featuresTitle: "Ce que vous pouvez faire maintenant :",
      features: [
        "Explorer notre collection de vidéos exclusives",
        "Découvrir nos modèles",
        "Acheter nos produits en boutique",
        "Souscrire à un abonnement premium",
      ],
      browseVideos: "Explorer les vidéos",
      unlimitedText: "Envie d'un accès illimité à tout notre catalogue ? Découvrez nos abonnements pour débloquer les vidéos exclusives, téléchargements et plus encore.",
      viewPlans: "Voir les abonnements",
      questions: "Si vous avez des questions, n'hésitez pas à nous contacter.",
    },
    resetPassword: {
      preview: "Vous avez demandé la réinitialisation de votre mot de passe",
      heading: "Réinitialisez votre mot de passe",
      body: "Nous avons reçu une demande de réinitialisation du mot de passe de votre compte BUKKAKERY. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.",
      cta: "Réinitialiser le mot de passe",
      expiresWarning: "Ce lien expirera dans 1 heure pour des raisons de sécurité.",
      securityNotice: "Si vous n'avez pas demandé cette réinitialisation, quelqu'un tente peut-être d'accéder à votre compte. Nous vous conseillons de vérifier votre sécurité.",
      fallback: "Si le bouton ne fonctionne pas, copiez et collez ce lien dans votre navigateur :",
    },
    passwordChanged: {
      preview: "Votre mot de passe a été mis à jour avec succès",
      heading: "Mot de passe mis à jour",
      confirmedPrefix: "Nous confirmons que votre mot de passe a été modifié avec succès le",
      secureBox: "Votre compte est sécurisé. Vous pouvez maintenant vous connecter avec votre nouveau mot de passe.",
      notMeNotice: "Si vous n'êtes pas à l'origine de ce changement, contactez immédiatement notre support ou demandez une nouvelle réinitialisation.",
      resetLink: "Réinitialiser le mot de passe si ce n'était pas moi",
      tipsTitle: "Pour votre sécurité, nous vous recommandons :",
      tips: [
        "D'utiliser un mot de passe unique pour chaque service",
        "De ne jamais partager votre mot de passe",
        "De vous déconnecter sur les appareils publics",
      ],
    },
    orderConfirmation: {
      preview: (n) => `Confirmation de commande #${n}`,
      heading: "Commande confirmée",
      body: "Merci pour votre achat ! Nous avons bien reçu votre commande et nous la préparons pour l'expédition. Voici le récapitulatif.",
      orderLabel: (n) => `Commande #${n}`,
      estimatedDelivery: "Livraison estimée",
      products: "Produits",
      quantity: "Quantité",
      subtotal: "Sous-total",
      discount: "Remise",
      shipping: "Livraison",
      free: "GRATUIT",
      total: "Total",
      shippingAddress: "Adresse de livraison",
      viewOrder: "Voir ma commande",
      questions: "Si vous avez des questions sur votre commande, contactez-nous.",
    },
    orderShipped: {
      preview: (n) => `Votre commande #${n} est en route`,
      heading: "Votre commande est en route",
      bodyPrefix: "Bonne nouvelle ! Votre commande",
      bodySuffix: "a été expédiée et est en chemin.",
      trackingTitle: "Informations de suivi",
      carrier: "Transporteur",
      trackingNumber: "Numéro de suivi",
      estimatedDelivery: "Livraison estimée",
      trackShipment: "Suivre le colis",
      deliveryNotice: "Vous recevrez votre colis dans les prochains jours. En cas d'absence, le transporteur laissera un avis de passage.",
      questions: "Si vous avez une question sur votre livraison, contactez-nous.",
      viewOrderDetails: "Voir les détails de la commande",
    },
    subscriptionActivated: {
      preview: (plan) => `Votre abonnement ${plan} est actif`,
      heading: "Abonnement activé",
      bodyPrefix: "Bienvenue au club ! Votre abonnement",
      bodySuffix: "est désormais actif et vous donne accès à tout le contenu exclusif.",
      activatedOn: (d) => `Votre abonnement a été activé avec succès le ${d}`,
      perMonth: "/mois",
      nextBilling: "Prochaine facturation",
      featuresTitle: "Vous pouvez désormais profiter de :",
      browseVideos: "Voir les vidéos exclusives",
      closing: "Merci d'avoir choisi BUKKAKERY. Notre équipe reste à votre disposition pour toute question.",
    },
  },
  de: {
    base: {
      notificationLine1: "Du hast diese Benachrichtigung von BUKKAKERY erhalten.",
      notificationLine2: "Ändere deine E-Mail-Einstellungen oder melde dich jederzeit unten ab.",
      transactionalLine1: "Diese E-Mail wurde von BUKKAKERY gesendet.",
      transactionalLine2: "Falls du diese E-Mail nicht angefordert hast, kannst du sie ignorieren.",
      managePreferences: "E-Mail-Einstellungen verwalten",
      unsubscribeOneClick: "Abmelden (1 Klick)",
      privacy: "Datenschutz",
      terms: "AGB",
      contact: "Kontakt",
      allRightsReserved: "Alle Rechte vorbehalten.",
    },
    greeting: (name) => `Hallo ${name || ""},`.replace(" ,", ","),
    regards: "Viele Grüße,",
    teamName: "Das BUKKAKERY-Team",
    verifyEmail: {
      preview: "Bestätige deine E-Mail-Adresse, um deine Registrierung abzuschließen",
      heading: "E-Mail bestätigen",
      body: "Vielen Dank für deine Registrierung bei BUKKAKERY. Um deine Registrierung abzuschließen und Zugriff auf alle exklusiven Inhalte zu erhalten, bestätige bitte deine E-Mail-Adresse.",
      cta: "E-Mail bestätigen",
      expires: "Dieser Link läuft in 24 Stunden ab. Falls du diese E-Mail nicht angefordert hast, kannst du sie ignorieren.",
      fallback: "Falls der Button nicht funktioniert, kopiere diesen Link in deinen Browser:",
    },
    welcome: {
      preview: "Dein Konto wurde bestätigt. Entdecke all unsere exklusiven Inhalte.",
      heading: "Willkommen bei BUKKAKERY",
      body: "Dein Konto wurde erfolgreich bestätigt. Du hast jetzt vollen Zugriff auf unsere Plattform mit exklusiven Inhalten in höchster Qualität.",
      featuresTitle: "Das kannst du jetzt tun:",
      features: [
        "Unsere exklusive Videosammlung entdecken",
        "Unsere Darstellerinnen kennenlernen",
        "Produkte in unserem Shop kaufen",
        "Für Premium-Zugang abonnieren",
      ],
      browseVideos: "Videos ansehen",
      unlimitedText: "Möchtest du unbegrenzten Zugriff auf alle Inhalte? Entdecke unsere Abo-Pläne für exklusive Videos, Downloads und mehr.",
      viewPlans: "Abo-Pläne ansehen",
      questions: "Bei Fragen kannst du dich jederzeit an uns wenden.",
    },
    resetPassword: {
      preview: "Du hast das Zurücksetzen deines Passworts angefordert",
      heading: "Passwort zurücksetzen",
      body: "Wir haben eine Anfrage zum Zurücksetzen des Passworts für dein BUKKAKERY-Konto erhalten. Falls du das nicht warst, ignoriere diese E-Mail.",
      cta: "Passwort zurücksetzen",
      expiresWarning: "Dieser Link ist aus Sicherheitsgründen 1 Stunde gültig.",
      securityNotice: "Falls du kein neues Passwort angefordert hast, versucht möglicherweise jemand auf dein Konto zuzugreifen. Bitte prüfe deine Kontosicherheit.",
      fallback: "Falls der Button nicht funktioniert, kopiere diesen Link in deinen Browser:",
    },
    passwordChanged: {
      preview: "Dein Passwort wurde erfolgreich aktualisiert",
      heading: "Passwort aktualisiert",
      confirmedPrefix: "Wir bestätigen, dass dein Passwort erfolgreich geändert wurde am",
      secureBox: "Dein Konto ist sicher. Du kannst dich jetzt mit deinem neuen Passwort anmelden.",
      notMeNotice: "Falls du diese Änderung nicht vorgenommen hast, kontaktiere bitte umgehend unseren Support oder setze dein Passwort zurück.",
      resetLink: "Passwort zurücksetzen, falls ich das nicht war",
      tipsTitle: "Zu deiner Sicherheit empfehlen wir:",
      tips: [
        "Für jeden Dienst ein eigenes Passwort zu verwenden",
        "Dein Passwort niemals mit anderen zu teilen",
        "Dich auf öffentlichen Geräten abzumelden",
      ],
    },
    orderConfirmation: {
      preview: (n) => `Bestellbestätigung #${n}`,
      heading: "Bestellung bestätigt",
      body: "Vielen Dank für deinen Einkauf! Wir haben deine Bestellung erhalten und bereiten sie für den Versand vor. Hier sind deine Bestelldetails.",
      orderLabel: (n) => `Bestellung #${n}`,
      estimatedDelivery: "Voraussichtliche Lieferung",
      products: "Produkte",
      quantity: "Menge",
      subtotal: "Zwischensumme",
      discount: "Rabatt",
      shipping: "Versand",
      free: "KOSTENLOS",
      total: "Gesamt",
      shippingAddress: "Lieferadresse",
      viewOrder: "Meine Bestellung ansehen",
      questions: "Bei Fragen zu deiner Bestellung helfen wir dir gerne weiter.",
    },
    orderShipped: {
      preview: (n) => `Deine Bestellung #${n} ist unterwegs`,
      heading: "Deine Bestellung ist unterwegs",
      bodyPrefix: "Gute Nachrichten! Deine Bestellung",
      bodySuffix: "wurde versandt und ist auf dem Weg zu dir.",
      trackingTitle: "Sendungsverfolgung",
      carrier: "Versanddienstleister",
      trackingNumber: "Sendungsnummer",
      estimatedDelivery: "Voraussichtliche Lieferung",
      trackShipment: "Sendung verfolgen",
      deliveryNotice: "Dein Paket trifft in den nächsten Tagen ein. Falls du nicht zu Hause bist, hinterlässt der Zusteller eine Benachrichtigung.",
      questions: "Bei Fragen zu deiner Sendung melde dich gerne bei uns.",
      viewOrderDetails: "Bestelldetails ansehen",
    },
    subscriptionActivated: {
      preview: (plan) => `Dein ${plan}-Abonnement ist aktiv`,
      heading: "Abonnement aktiviert",
      bodyPrefix: "Willkommen im Club! Dein",
      bodySuffix: "Abonnement ist jetzt aktiv und du hast Zugriff auf alle exklusiven Inhalte.",
      activatedOn: (d) => `Dein Abonnement wurde erfolgreich aktiviert am ${d}`,
      perMonth: "/Monat",
      nextBilling: "Nächste Abrechnung",
      featuresTitle: "Du kannst jetzt genießen:",
      browseVideos: "Exklusive Videos ansehen",
      closing: "Vielen Dank, dass du dich für BUKKAKERY entschieden hast. Bei Fragen zu deinem Abo sind wir gerne für dich da.",
    },
  },
  pt: {
    base: {
      notificationLine1: "Recebeu esta notificação da BUKKAKERY.",
      notificationLine2: "Atualize as suas preferências de e-mail ou cancele a subscrição a qualquer momento abaixo.",
      transactionalLine1: "Este e-mail foi enviado pela BUKKAKERY.",
      transactionalLine2: "Se não solicitou este e-mail, pode ignorá-lo com segurança.",
      managePreferences: "Gerir preferências de e-mail",
      unsubscribeOneClick: "Cancelar subscrição (1 clique)",
      privacy: "Privacidade",
      terms: "Termos",
      contact: "Contacto",
      allRightsReserved: "Todos os direitos reservados.",
    },
    greeting: (name) => `Olá ${name || ""},`.replace(" ,", ","),
    regards: "Com os melhores cumprimentos,",
    teamName: "A equipa BUKKAKERY",
    verifyEmail: {
      preview: "Verifique o seu e-mail para concluir o registo",
      heading: "Verifique o seu e-mail",
      body: "Obrigado por se registar na BUKKAKERY. Para concluir o registo e aceder a todo o conteúdo exclusivo, verifique o seu endereço de e-mail clicando no botão abaixo.",
      cta: "Verificar e-mail",
      expires: "Este link expira em 24 horas. Se não solicitou este e-mail, pode ignorá-lo.",
      fallback: "Se o botão não funcionar, copie e cole este link no seu navegador:",
    },
    welcome: {
      preview: "A sua conta foi verificada. Explore todo o nosso conteúdo exclusivo.",
      heading: "Bem-vindo à BUKKAKERY",
      body: "A sua conta foi verificada com sucesso. Já tem acesso completo à nossa plataforma com conteúdo exclusivo da mais alta qualidade.",
      featuresTitle: "O que pode fazer agora:",
      features: [
        "Explorar a nossa coleção exclusiva de vídeos",
        "Descobrir as nossas modelos",
        "Comprar produtos na nossa loja",
        "Subscrever para acesso premium",
      ],
      browseVideos: "Explorar vídeos",
      unlimitedText: "Quer acesso ilimitado a todo o conteúdo? Veja os nossos planos de subscrição para desbloquear vídeos exclusivos, downloads e muito mais.",
      viewPlans: "Ver planos de subscrição",
      questions: "Se tiver alguma dúvida, não hesite em contactar-nos.",
    },
    resetPassword: {
      preview: "Solicitou a redefinição da sua palavra-passe",
      heading: "Redefina a sua palavra-passe",
      body: "Recebemos um pedido para redefinir a palavra-passe da sua conta BUKKAKERY. Se não fez este pedido, pode ignorar este e-mail.",
      cta: "Redefinir palavra-passe",
      expiresWarning: "Este link expira em 1 hora por motivos de segurança.",
      securityNotice: "Se não pediu a redefinição da palavra-passe, alguém pode estar a tentar aceder à sua conta. Recomendamos rever a segurança da sua conta.",
      fallback: "Se o botão não funcionar, copie e cole este link no seu navegador:",
    },
    passwordChanged: {
      preview: "A sua palavra-passe foi atualizada com sucesso",
      heading: "Palavra-passe atualizada",
      confirmedPrefix: "Confirmamos que a sua palavra-passe foi atualizada com sucesso em",
      secureBox: "A sua conta está segura. Já pode iniciar sessão com a nova palavra-passe.",
      notMeNotice: "Se não efetuou esta alteração, contacte imediatamente a nossa equipa de suporte ou peça uma nova redefinição.",
      resetLink: "Redefinir palavra-passe se não fui eu",
      tipsTitle: "Para sua segurança, recomendamos:",
      tips: [
        "Usar palavras-passe únicas para cada serviço",
        "Nunca partilhar a sua palavra-passe com ninguém",
        "Terminar sessão em dispositivos públicos",
      ],
    },
    orderConfirmation: {
      preview: (n) => `Confirmação de encomenda #${n}`,
      heading: "Encomenda confirmada",
      body: "Obrigado pela sua compra! Recebemos a sua encomenda e estamos a prepará-la para envio. Abaixo encontra todos os detalhes.",
      orderLabel: (n) => `Encomenda #${n}`,
      estimatedDelivery: "Entrega estimada",
      products: "Produtos",
      quantity: "Quantidade",
      subtotal: "Subtotal",
      discount: "Desconto",
      shipping: "Envio",
      free: "GRÁTIS",
      total: "Total",
      shippingAddress: "Morada de envio",
      viewOrder: "Ver a minha encomenda",
      questions: "Se tiver dúvidas sobre a sua encomenda, contacte-nos.",
    },
    orderShipped: {
      preview: (n) => `A sua encomenda #${n} está a caminho`,
      heading: "A sua encomenda está a caminho",
      bodyPrefix: "Boas notícias! A sua encomenda",
      bodySuffix: "foi enviada e está a caminho.",
      trackingTitle: "Informações de seguimento",
      carrier: "Transportadora",
      trackingNumber: "Número de seguimento",
      estimatedDelivery: "Entrega estimada",
      trackShipment: "Seguir envio",
      deliveryNotice: "Receberá a sua encomenda nos próximos dias. Caso não esteja em casa, a transportadora deixará um aviso.",
      questions: "Se tiver alguma questão sobre o envio, contacte-nos.",
      viewOrderDetails: "Ver detalhes da encomenda",
    },
    subscriptionActivated: {
      preview: (plan) => `A sua subscrição ${plan} está ativa`,
      heading: "Subscrição ativada",
      bodyPrefix: "Bem-vindo ao clube! A sua subscrição",
      bodySuffix: "está agora ativa e já tem acesso a todo o conteúdo exclusivo.",
      activatedOn: (d) => `A sua subscrição foi ativada com sucesso em ${d}`,
      perMonth: "/mês",
      nextBilling: "Próxima cobrança",
      featuresTitle: "Já pode desfrutar de:",
      browseVideos: "Ver vídeos exclusivos",
      closing: "Obrigado por escolher a BUKKAKERY. Estamos disponíveis para qualquer questão sobre a sua subscrição.",
    },
  },
  it: {
    base: {
      notificationLine1: "Hai ricevuto questa notifica da BUKKAKERY.",
      notificationLine2: "Aggiorna le tue preferenze email o disiscriviti in qualsiasi momento qui sotto.",
      transactionalLine1: "Questa email è stata inviata da BUKKAKERY.",
      transactionalLine2: "Se non hai richiesto questa email, puoi ignorarla tranquillamente.",
      managePreferences: "Gestisci preferenze email",
      unsubscribeOneClick: "Disiscriviti (1 clic)",
      privacy: "Privacy",
      terms: "Termini",
      contact: "Contatti",
      allRightsReserved: "Tutti i diritti riservati.",
    },
    greeting: (name) => `Ciao ${name || ""},`.replace(" ,", ","),
    regards: "Cordiali saluti,",
    teamName: "Il team BUKKAKERY",
    verifyEmail: {
      preview: "Verifica il tuo indirizzo email per completare la registrazione",
      heading: "Verifica la tua email",
      body: "Grazie per esserti registrato su BUKKAKERY. Per completare la registrazione e accedere a tutti i nostri contenuti esclusivi, verifica la tua email cliccando il pulsante qui sotto.",
      cta: "Verifica email",
      expires: "Questo link scadrà tra 24 ore. Se non hai richiesto questa email, puoi ignorarla.",
      fallback: "Se il pulsante non funziona, copia e incolla questo link nel browser:",
    },
    welcome: {
      preview: "Il tuo account è stato verificato. Esplora tutti i nostri contenuti esclusivi.",
      heading: "Benvenuto su BUKKAKERY",
      body: "Il tuo account è stato verificato con successo. Ora hai accesso completo alla nostra piattaforma con contenuti esclusivi di altissima qualità.",
      featuresTitle: "Cosa puoi fare ora:",
      features: [
        "Esplorare la nostra collezione di video esclusivi",
        "Scoprire le nostre performer",
        "Acquistare prodotti nel nostro shop",
        "Abbonarti per l'accesso premium",
      ],
      browseVideos: "Esplora i video",
      unlimitedText: "Vuoi accesso illimitato a tutto il catalogo? Scopri i nostri piani di abbonamento per sbloccare video esclusivi, download e molto altro.",
      viewPlans: "Vedi i piani di abbonamento",
      questions: "Per qualsiasi domanda, non esitare a contattarci.",
    },
    resetPassword: {
      preview: "Hai richiesto di reimpostare la tua password",
      heading: "Reimposta la password",
      body: "Abbiamo ricevuto una richiesta per reimpostare la password del tuo account BUKKAKERY. Se non hai effettuato questa richiesta, ignora questa email.",
      cta: "Reimposta password",
      expiresWarning: "Questo link scadrà tra 1 ora per motivi di sicurezza.",
      securityNotice: "Se non hai richiesto il ripristino, qualcuno potrebbe tentare di accedere al tuo account. Ti consigliamo di verificare la sicurezza del tuo account.",
      fallback: "Se il pulsante non funziona, copia e incolla questo link nel browser:",
    },
    passwordChanged: {
      preview: "La tua password è stata aggiornata correttamente",
      heading: "Password aggiornata",
      confirmedPrefix: "Confermiamo che la tua password è stata aggiornata correttamente il",
      secureBox: "Il tuo account è al sicuro. Ora puoi accedere con la tua nuova password.",
      notMeNotice: "Se non hai effettuato questa modifica, contatta immediatamente il nostro supporto o richiedi un nuovo ripristino.",
      resetLink: "Reimposta password se non sono stato io",
      tipsTitle: "Per la tua sicurezza, ti consigliamo di:",
      tips: [
        "Usare password uniche per ogni servizio",
        "Non condividere mai la tua password",
        "Disconnetterti dai dispositivi pubblici",
      ],
    },
    orderConfirmation: {
      preview: (n) => `Conferma ordine #${n}`,
      heading: "Ordine confermato",
      body: "Grazie per il tuo acquisto! Abbiamo ricevuto il tuo ordine e lo stiamo preparando per la spedizione. Ecco i dettagli.",
      orderLabel: (n) => `Ordine #${n}`,
      estimatedDelivery: "Consegna stimata",
      products: "Prodotti",
      quantity: "Quantità",
      subtotal: "Subtotale",
      discount: "Sconto",
      shipping: "Spedizione",
      free: "GRATIS",
      total: "Totale",
      shippingAddress: "Indirizzo di spedizione",
      viewOrder: "Vedi il mio ordine",
      questions: "Se hai domande sul tuo ordine, contattaci.",
    },
    orderShipped: {
      preview: (n) => `Il tuo ordine #${n} è in viaggio`,
      heading: "Il tuo ordine è in viaggio",
      bodyPrefix: "Ottime notizie! Il tuo ordine",
      bodySuffix: "è stato spedito ed è in arrivo.",
      trackingTitle: "Informazioni di tracciamento",
      carrier: "Corriere",
      trackingNumber: "Numero di tracciamento",
      estimatedDelivery: "Consegna stimata",
      trackShipment: "Traccia spedizione",
      deliveryNotice: "Riceverai il pacco nei prossimi giorni. Se non sei in casa, il corriere lascerà un avviso o riproverà la consegna.",
      questions: "Se hai domande sulla spedizione, contattaci.",
      viewOrderDetails: "Vedi dettagli ordine",
    },
    subscriptionActivated: {
      preview: (plan) => `Il tuo abbonamento ${plan} è attivo`,
      heading: "Abbonamento attivo",
      bodyPrefix: "Benvenuto nel club! Il tuo abbonamento",
      bodySuffix: "è ora attivo e hai accesso a tutti i contenuti esclusivi.",
      activatedOn: (d) => `Il tuo abbonamento è stato attivato correttamente il ${d}`,
      perMonth: "/mese",
      nextBilling: "Prossimo rinnovo",
      featuresTitle: "Ora puoi accedere a:",
      browseVideos: "Guarda i video esclusivi",
      closing: "Grazie per aver scelto BUKKAKERY. Per qualsiasi domanda sul tuo abbonamento siamo qui per aiutarti.",
    },
  },
  ja: {
    base: {
      notificationLine1: "この通知は BUKKAKERY から送信されました。",
      notificationLine2: "メール設定の変更や配信停止は以下からいつでも行えます。",
      transactionalLine1: "このメールは BUKKAKERY から送信されました。",
      transactionalLine2: "お心当たりがない場合は、このメールを破棄してください。",
      managePreferences: "メール設定を管理",
      unsubscribeOneClick: "ワンクリック配信停止",
      privacy: "プライバシー",
      terms: "利用規約",
      contact: "お問い合わせ",
      allRightsReserved: "All rights reserved.",
    },
    greeting: (name) => (name ? `${name} 様、` : "こんにちは、"),
    regards: "よろしくお願いいたします。",
    teamName: "BUKKAKERY チーム",
    verifyEmail: {
      preview: "登録を完了するにはメールアドレスを確認してください",
      heading: "メールアドレスの確認",
      body: "BUKKAKERY へのご登録ありがとうございます。登録を完了し限定コンテンツへアクセスするには、下のボタンからメールアドレスを確認してください。",
      cta: "メールアドレスを確認",
      expires: "このリンクの有効期限は24時間です。お心当たりがない場合は破棄してください。",
      fallback: "ボタンが機能しない場合は、以下のURLをブラウザにコピー＆ペーストしてください：",
    },
    welcome: {
      preview: "アカウントの確認が完了しました。限定コンテンツをお楽しみください。",
      heading: "BUKKAKERY へようこそ",
      body: "アカウントの確認が正常に完了しました。高品質な限定コンテンツをお楽しみいただけます。",
      featuresTitle: "ご利用いただける機能：",
      features: [
        "限定動画コレクションの閲覧",
        "パフォーマーのチェック",
        "公式ショップでのお買い物",
        "プレミアム会員へのアップグレード",
      ],
      browseVideos: "動画を見る",
      unlimitedText: "すべてのコンテンツを無制限で楽しみたいですか？サブスクリプションプランで限定動画やダウンロード機能をご利用いただけます。",
      viewPlans: "プランを見る",
      questions: "ご不明な点がございましたらお気軽にお問い合わせください。",
    },
    resetPassword: {
      preview: "パスワード再設定のリクエストを受け付けました",
      heading: "パスワードの再設定",
      body: "BUKKAKERY アカウントのパスワード再設定リクエストを受け付けました。お心当たりがない場合はこのメールを無視してください。",
      cta: "パスワードを再設定",
      expiresWarning: "セキュリティのため、このリンクは1時間で期限切れになります。",
      securityNotice: "リクエストした覚えがない場合は、第三者がアクセスを試みている可能性があります。アカウントのセキュリティをご確認ください。",
      fallback: "ボタンが機能しない場合は、以下のURLをブラウザにコピー＆ペーストしてください：",
    },
    passwordChanged: {
      preview: "パスワードが正常に更新されました",
      heading: "パスワードを更新しました",
      confirmedPrefix: "パスワードが正常に変更されたことを確認しました：",
      secureBox: "アカウントは安全に保護されています。新しいパスワードでログインできます。",
      notMeNotice: "この変更にお心当たりがない場合は、すぐにサポートへご連絡いただくかパスワードを再設定してください。",
      resetLink: "心当たりがない場合はパスワードを再設定",
      tipsTitle: "安全にご利用いただくためのヒント：",
      tips: [
        "サービスごとに異なるパスワードを使用する",
        "パスワードを他人と共有しない",
        "共有端末では必ずログアウトする",
      ],
    },
    orderConfirmation: {
      preview: (n) => `ご注文確認 #${n}`,
      heading: "ご注文が確定しました",
      body: "ご購入ありがとうございます！ご注文を受け付け、発送の準備を進めております。ご注文内容は以下の通りです。",
      orderLabel: (n) => `ご注文番号 #${n}`,
      estimatedDelivery: "お届け予定",
      products: "商品",
      quantity: "数量",
      subtotal: "小計",
      discount: "割引",
      shipping: "送料",
      free: "無料",
      total: "合計",
      shippingAddress: "お届け先住所",
      viewOrder: "注文を確認する",
      questions: "ご注文に関するご質問はお気軽にお問い合わせください。",
    },
    orderShipped: {
      preview: (n) => `ご注文 #${n} を発送しました`,
      heading: "ご注文を発送しました",
      bodyPrefix: "ご注文",
      bodySuffix: "が発送され、お届けに向かっています。",
      trackingTitle: "配送追跡情報",
      carrier: "配送業者",
      trackingNumber: "追跡番号",
      estimatedDelivery: "お届け予定",
      trackShipment: "配送状況を追跡",
      deliveryNotice: "数日以内にお届け予定です。ご不在の場合は不在票が入るか再配達となります。",
      questions: "配送についてご不明な点がございましたらお問い合わせください。",
      viewOrderDetails: "注文詳細を見る",
    },
    subscriptionActivated: {
      preview: (plan) => `${plan} プランが有効になりました`,
      heading: "サブスクリプション有効化",
      bodyPrefix: "ようこそ！",
      bodySuffix: "プランが有効になり、すべての限定コンテンツにアクセスできるようになりました。",
      activatedOn: (d) => `サブスクリプションは ${d} に有効化されました`,
      perMonth: "/月",
      nextBilling: "次回請求日",
      featuresTitle: "ご利用いただける特典：",
      browseVideos: "限定動画を見る",
      closing: "BUKKAKERY をお選びいただきありがとうございます。ご不明な点がございましたらお気軽にお問い合わせください。",
    },
  },
}

export function getEmailCopy(locale?: AppLocale | string | null): EmailCopyBundle {
  const normalized = resolveLocale(locale)
  return EMAIL_COPY[normalized] || EMAIL_COPY.en
}
