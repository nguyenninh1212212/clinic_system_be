import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  AnyAccountJwtGuard,
  PatientJwtGuard,
  JwtGuard,
} from 'src/core/guards/jwt.guard';
import { ApiResponse } from 'src/core/base/api-response';
import {
  ConfirmIdentityLinkDto,
  RequestIdentityLinkDto,
  GrantAccessDto,
  IssueProfileVerificationDto,
  MyPatientsQueryDto,
  RedeemProfileVerificationDto,
  UpdateAccessDto,
} from './dto/user-patient-access.dto';
import { PatientIdentityLinkService } from './patient-identity-link.service';
import { UserPatientAccessService } from './user-patient-access.service';

@ApiTags('Patient Profile Access')
@ApiBearerAuth()
@Controller(['patient-profile-access', 'user-patient-access'])
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class UserPatientAccessController {
  constructor(
    private readonly access: UserPatientAccessService,
    private readonly identityLink: PatientIdentityLinkService,
  ) {}
  @Get('my-patients')
  @UseGuards(PatientJwtGuard)
  async mine(@Req() req: Request, @Query() query: MyPatientsQueryDto) {
    return ApiResponse.ok(
      await this.access.findMyPatients(req.user!.id, query),
    );
  }
  @Get('check/:patientId')
  @UseGuards(PatientJwtGuard)
  async check(
    @Req() req: Request,
    @Param('patientId', ParseUUIDPipe) id: string,
  ) {
    return ApiResponse.ok(await this.access.checkAccess(req.user!.id, id));
  }
  @Get('patient/:patientId/accessors')
  @UseGuards(AnyAccountJwtGuard)
  async accessors(
    @Req() req: Request,
    @Param('patientId', ParseUUIDPipe) id: string,
  ) {
    return ApiResponse.ok(
      await this.access.findAccessorsOfPatient(id, req.user!),
    );
  }
  @Post('grant')
  @UseGuards(AnyAccountJwtGuard)
  async grant(@Req() req: Request, @Body() dto: GrantAccessDto) {
    return ApiResponse.created(await this.access.grantAccess(dto, req.user!));
  }
  @Patch(':id')
  @UseGuards(AnyAccountJwtGuard)
  async update(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAccessDto,
  ) {
    return ApiResponse.ok(await this.access.updateAccess(id, dto, req.user!));
  }
  @Delete(':id/revoke')
  @UseGuards(AnyAccountJwtGuard)
  async revoke(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    await this.access.revokeAccess(id, req.user!);
    return ApiResponse.message('Đã thu hồi quyền');
  }
  @Post('patient/:patientId/verifications')
  @UseGuards(JwtGuard)
  issue(
    @Req() req: Request,
    @Param('patientId', ParseUUIDPipe) id: string,
    @Body() dto: IssueProfileVerificationDto,
  ) {
    return this.access.issueVerification(id, dto, req.user!);
  }
  @Post('identity/request-otp')
  @HttpCode(202)
  @UseGuards(PatientJwtGuard)
  async requestIdentityOtp(
    @Req() req: Request,
    @Body() dto: RequestIdentityLinkDto,
  ) {
    return ApiResponse.ok(
      await this.identityLink.request(dto.identityNumber, req.user!, req.ip),
      'Đã tiếp nhận yêu cầu xác minh',
      202,
    );
  }
  @Post('identity/confirm')
  @HttpCode(200)
  @UseGuards(PatientJwtGuard)
  async confirmIdentity(
    @Req() req: Request,
    @Body() dto: ConfirmIdentityLinkDto,
  ) {
    return ApiResponse.ok(
      await this.identityLink.confirm(
        dto.challengeId,
        dto.otp,
        req.user!,
        req.ip,
      ),
    );
  }
  @Post('redeem')
  @UseGuards(PatientJwtGuard)
  async redeem(@Req() req: Request, @Body() dto: RedeemProfileVerificationDto) {
    return ApiResponse.ok(
      await this.access.redeemVerification(dto.verificationToken, req.user!),
    );
  }
}
