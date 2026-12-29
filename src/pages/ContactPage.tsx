import ContactForm from "@/components/contact/ContactForm"
import AppLink from "@/components/ui/AppLink"
import Container from "@/components/ui/Container"
import PageIntro from "@/components/ui/PageIntro"
import { getContactDetails } from "@/data/contact"
import { useSiteContact } from "@/hooks/useSiteContact"
import { useI18n } from "@/i18n/i18nContext"
import "./ContactPage.css"

const pad = (value: number) => String(value).padStart(2, "0")

export default function ContactPage() {
  const { t, locale } = useI18n()
  const copy = t.contact
  const contact = useSiteContact()
  const contactDetails = getContactDetails(t, contact)

  return (
    <div className="contact-page">
      <PageIntro intro={copy.intro} />

      <Container
        as="section"
        className="contact-main"
        aria-label={copy.mainLabel}
      >
        <div className="contact-info">
          <p className="contact-info__intro">{copy.infoIntro}</p>
          <dl className="contact-info__details">
            {contactDetails.map((detail) => (
              <div key={detail.label}>
                <dt>{detail.label}</dt>
                <dd>
                  {detail.href ? (
                    <AppLink href={detail.href}>
                      {detail.ltr ? (
                        <bdi dir="ltr">{detail.lines.join(" ")}</bdi>
                      ) : (
                        detail.lines.join(" ")
                      )}
                    </AppLink>
                  ) : (
                    detail.lines.map((line) => (
                      <span key={line}>
                        {detail.ltr ? <bdi dir="ltr">{line}</bdi> : line}
                      </span>
                    ))
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <ContactForm />
      </Container>

      <Container
        as="section"
        className="contact-help"
        aria-label={copy.branches.label}
      >
        <p className="eyebrow">{copy.branches.label}</p>
        <ul>
          {contact.stores.map((store, index) => (
            <li key={store.id}>
              <span aria-hidden="true">{pad(index + 1)}</span>
              <h2>{store.name[locale]}</h2>
              {store.address[locale] && <p>{store.address[locale]}</p>}
              {store.mapUrl && (
                <p>
                  <AppLink href={store.mapUrl}>{copy.branches.maps}</AppLink>
                </p>
              )}
            </li>
          ))}
        </ul>
      </Container>

      <Container
        as="section"
        className="contact-help"
        aria-label={copy.helpLabel}
      >
        <ul>
          {copy.help.map((service, index) => (
            <li key={service.title}>
              <span aria-hidden="true">{pad(index + 1)}</span>
              <h2>{service.title}</h2>
              <p>{service.text}</p>
            </li>
          ))}
        </ul>
      </Container>
    </div>
  )
}
