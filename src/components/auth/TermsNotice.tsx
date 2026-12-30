import Link from 'next/link'

/**
 * The agreement line on every screen that creates an account. It sits directly above the button it names, in normal body colour
 * with underlined links, because courts enforce online terms only when the person was clearly shown them at the moment they
 * clicked. Keep it next to the button, never in a footer or in smaller, paler text. `action` is the button's own label.
 */
export function TermsNotice({ action }: { action: string }) {
  return (
    <p className="text-sm text-foreground">
      By clicking {action}, you confirm you are at least 18, agree to our{' '}
      <Link href="/terms" target="_blank" className="font-medium text-primary underline underline-offset-4">
        Terms of Service
      </Link>
      , including arbitration and limits on our liability, and acknowledge our{' '}
      <Link href="/privacy-policy" target="_blank" className="font-medium text-primary underline underline-offset-4">
        Privacy Policy
      </Link>
      .
    </p>
  )
}
