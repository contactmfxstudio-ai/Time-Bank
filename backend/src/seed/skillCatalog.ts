import 'dotenv/config';
import { connectDatabase, disconnectDatabase } from '../config/db.ts';
import { SkillCategoryModel, SkillItemModel, TenantModel } from '../modules/tenants/tenant.models.ts';

const catalog = [
  { key: 'programming', name: 'Programming', skills: ['Python', 'Web Development', 'JavaScript', 'Git and GitHub'] },
  { key: 'design', name: 'Design', skills: ['UI Design', 'Figma', 'Graphic Design'] },
  { key: 'communication', name: 'Communication', skills: ['Public Speaking', 'Presentation Skills', 'Interview Practice'] },
];

async function seedCatalog() {
  const slug = process.argv[2];
  const uri = process.env.MONGODB_URI;
  if (!slug || !uri) throw new Error('Specify a tenant slug and set MONGODB_URI.');
  await connectDatabase(uri);
  try {
    const tenant = await TenantModel.findOne({ slug, status: 'active' }).lean();
    if (!tenant) throw new Error('Active tenant not found.');

    for (const category of catalog) {
      const categoryId = (await SkillCategoryModel.findOne({ tenantId: tenant.id, name: category.name }).lean())?.id
        ?? (await SkillCategoryModel.findOneAndUpdate(
          { id: tenant.id + ':category:' + category.key },
          { $setOnInsert: { tenantId: tenant.id, name: category.name, active: true } },
          { upsert: true, returnDocument: 'after' }
        )).id;

      for (const name of category.skills) {
        const existing = await SkillItemModel.exists({ tenantId: tenant.id, categoryId, name });
        if (existing) continue;
        await SkillItemModel.updateOne(
          { id: categoryId + ':' + name.toLowerCase().replaceAll(' ', '-') },
          { $setOnInsert: { tenantId: tenant.id, categoryId, categoryName: category.name, name, active: true, teacherCount: 0 } },
          { upsert: true }
        );
      }
    }
    console.log('Starter skill catalog checked for ' + tenant.slug);
  } finally {
    await disconnectDatabase();
  }
}

seedCatalog().catch(() => {
  console.error('Skill catalog seed failed. Check database access and the active tenant slug.');
  process.exitCode = 1;
});
