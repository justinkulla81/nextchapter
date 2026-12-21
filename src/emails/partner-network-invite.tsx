import { Body, Card, CardEmail, Headline, LinkButton, Small, Wordmark } from '@/lib/email/card-layout'

interface Props {
  orgName: string
  partnerName: string
  contactName: string | null
  inviteUrl: string
  // What the partner gets once it joins, in one line (the access preset's words).
  sees: string
}

// A workforce organization invites a partner organization (a county, college, chamber or economic development partner) into its
// talent network, from Admin › Overview or Partner Hub. Sent only to the contact the organization's administrator listed.
export default function PartnerNetworkInviteEmail({ orgName, partnerName, contactName, inviteUrl, sees }: Props) {
  return (
    <CardEmail preheader={`${orgName} invited ${partnerName} to its talent network.`} audience="employer">
      <Card pad="28px 32px 36px">
        <Wordmark label="Partner invite" />
        <Headline>
          {orgName} invited {partnerName} to its talent network
        </Headline>
        <Body>{contactName ? `Hi ${contactName.split(' ')[0]},` : 'Hello,'}</Body>
        <Body>
          {orgName} is bringing employers, colleges and partners together around one picture of the jobs and skills in the region, and would like {partnerName} to be part of it. It takes about
          two minutes and is free. Once you join: {sees.charAt(0).toLowerCase() + sees.slice(1)}
        </Body>
        <LinkButton href={inviteUrl}>See the invitation</LinkButton>
        <Small>{orgName} asked NextChapter to send this. If you weren&apos;t expecting it, you can ignore this email.</Small>
      </Card>
    </CardEmail>
  )
}
