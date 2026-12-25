import { PageHeader } from '@/components/ui'
import { CompanyUnits } from '../../configuracao/CompanyUnits'

export default function BranchesPage() {
  return <section>
    <PageHeader title="Unidades da empresa" description="Escolha uma unidade para consultar a equipe ou cadastrar um vendedor. Para transferir um vendedor, edite a unidade no cadastro dele." />
    <CompanyUnits />
  </section>
}
